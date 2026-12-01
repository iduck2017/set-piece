import { hitchManager } from "../dep/dep-consumer-manager";
import { useBlink } from "../hooks/use-blink";
import type { Tag } from "../tag/tag-registry";
import { hitchService } from "./hitch-service";

/** Refresh hitch bindings using the dependencies changed during this blink. */
class HitchConsumerResolver {
    private readonly _queue = new Set<Tag>();

    @useBlink()
    public register(dep: Tag) { this._queue.add(dep); }

    public check() { return this._queue.size > 0; }

    public resolve() {
        const changes = [...this._queue];
        this._queue.clear();
        const consumers = hitchManager.query(changes);
        for (const tag of consumers) hitchManager.unbind(tag);
        for (const tag of consumers) {
            hitchService.unbind(tag);
            hitchService.bind(tag);
        }
    }
}

export const hitchConsumerResolver = new HitchConsumerResolver();
