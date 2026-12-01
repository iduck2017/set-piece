import { Event, Hitch, Model, useAnime, useBlink, useDep, useEventConsumer, useHitchConsumer, useModel, useStory } from "../src";

class BeforePing extends Hitch<string[]> {}
class Ping extends Event<string[]> {}

@useModel()
class Source extends Model {
    public ping(records: string[]) {
        this.emit(new BeforePing(records));
    }

    public notify(records: string[]) { this.emit(new Ping(records)); }

    @useAnime()
    public async anime(records: string[]) {
        this.ping(records);
        await Promise.resolve();
        records.push("after await");
    }

    @useStory()
    public story(records: string[]) {
        this.emit(new Ping(records));
        this.ping(records);
        records.push("done");
    }

    @useEventConsumer((self: Source) => [self, Ping])
    private handlePing(event: Ping) { event.detail.push("event"); }
}

@useModel()
class Listener extends Model {
    @useDep()
    public sources: Source[] = [];

    @useHitchConsumer((self: Listener) => [self.sources, BeforePing])
    private before(hitch: BeforePing) {
        hitch.detail.push("hitch");
    }

    @useBlink()
    public move(source: Source, next: Source, records: string[]) {
        this.sources = [next];
        source.ping(records);
        next.ping(records);
    }
}

describe("hitch", () => {
    it("delivers inline inside a story before the emitter continues", () => {
        const source = new Source();
        const listener = new Listener();
        listener.sources = [source];
        const records: string[] = [];
        source.story(records);
        expect(records).toEqual(["hitch", "done", "event"]);
    });

    it("runs inside an async anime before the first await, including after rebinding", async () => {
        const source = new Source();
        const listener = new Listener();
        listener.sources = [source];
        listener._internal.init();
        const records: string[] = [];
        const finished = source.anime(records);
        expect(records).toEqual(["hitch"]);
        await finished;
        expect(records).toEqual(["hitch", "after await"]);
    });

    it("deduplicates sources and uses the current bindings until blink ends", () => {
        const first = new Source();
        const next = new Source();
        const listener = new Listener();
        listener.sources.push(first, first);
        const records: string[] = [];
        listener.move(first, next, records);
        expect(records).toEqual(["hitch"]);
        first.ping(records);
        expect(records).toEqual(["hitch"]);
        next.ping(records);
        expect(records).toEqual(["hitch", "hitch"]);
    });

    it("rebinds event and hitch subscriptions together at the blink boundary", () => {
        @useModel()
        class Subscriber extends Model {
            @useDep()
            public eventSource?: Source;
            @useDep()
            public hitchSource?: Source;

            @useEventConsumer((self: Subscriber) => [self.eventSource, Ping])
            @useHitchConsumer((self: Subscriber) => [self.hitchSource, BeforePing])
            private handle(message: Ping | BeforePing) {
                message.detail.push(message instanceof Ping ? "subscribed event" : "subscribed hitch");
            }

            @useBlink()
            public move(previous: Source, next: Source, records: string[]) {
                this.eventSource = next;
                this.hitchSource = next;
                previous.notify(records);
                previous.ping(records);
                next.notify(records);
                next.ping(records);
            }
        }

        const previous = new Source();
        const next = new Source();
        const records: string[] = [];
        const subscriber = new Subscriber();
        subscriber.eventSource = previous;
        subscriber.hitchSource = previous;
        subscriber.move(previous, next, records);
        expect(records).toEqual(["event", "subscribed event", "subscribed hitch", "event"]);

        records.length = 0;
        previous.notify(records);
        previous.ping(records);
        next.notify(records);
        next.ping(records);
        expect(records).toEqual(["event", "event", "subscribed event", "subscribed hitch"]);

        subscriber.hitchSource = previous;
        records.length = 0;
        previous.notify(records);
        previous.ping(records);
        next.notify(records);
        next.ping(records);
        expect(records).toEqual(["event", "subscribed hitch", "event", "subscribed event"]);
    });

    it("delivers to all bound consumers", () => {
        const source = new Source();
        const first = new Listener();
        const second = new Listener();
        first.sources = [source];
        second.sources = [source];
        const records: string[] = [];
        source.ping(records);
        expect(records).toEqual(["hitch", "hitch"]);
    });
});
