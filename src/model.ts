import { childRegistry } from "./child/child-registry";
import { depCollector } from "./dep/dep-collector";
import { depService } from "./dep/dep-service";
import { decorConsumerRegistry } from "./decor/decor-consumer-registry";
import { decorService } from "./decor/decor-service";
import { effectRegistry } from "./effect/effect-registry";
import { Hitch } from "./hitch";
import { hitchConsumerRegistry } from "./hitch/hitch-consumer-registry";
import { hitchService } from "./hitch/hitch-service";
import { Event } from "./event";
import { eventConsumerRegistry } from "./event/event-consumer-registry";
import { eventService } from "./event/event-service";
import { memoRegistry } from "./memo/memo-registry";
import { routeRegistry } from "./route/route-registry";
import { routeResolver } from "./route/route-resolver";
import { eventResolver } from "./event/event-resolver";
import { useStory } from "./hooks/use-story";
import { tagRegistry } from "./tag/tag-registry";
import { ticketService } from "./utils/ticket-service";
import { Frame } from "./frame";
import { frameService } from "./frame/frame-service";
import { frameConsumerRegistry } from "./frame/frame-consumer-registry";
import { useAnime } from "./hooks/use-anime";
import { useBlink } from "./hooks/use-blink";
import { finalizationRegistry } from "./utils/finalization-registry";
import { refResolver } from "./ref/ref-resolver";
import { useDep } from "./hooks/use-dep";
import { useMemo } from "./hooks/use-memo";
import { useAction } from "./hooks/use-action";
import { storeService } from "./store/store-service";

/**
 * Base class for reactive domain objects managed by set-piece.
 */
export abstract class Model {
    protected readonly _brand = Symbol('model')

    protected _uuid: string = ticketService.query()
    public get uuid() { return this._uuid; }

    public get name() { return this.constructor.name; }

    constructor() {
        finalizationRegistry.register(this, `${this.constructor.name}#${this._uuid}`);
    }

    /** Copy persisted fields and children, preserving UUIDs and state values. */
    public copy(): this | undefined {
        const config = storeService.save(this);
        const model = storeService.load(config);
        if (!model) return;
        if (!(model instanceof this.constructor)) return;
        return model as this;
    }

    /**
     * Initialize all reactive registrations for this model.
     *
     * This runs from `ModelResolver` inside a blink. It warms memo getters,
     * executes effects once, and binds decor, event, frame, and hitch consumers for
     * the first time.
     *
     * @returns Nothing.
     */
    private _init() {
        /** Warm memo getters so their dependencies are collected immediately. */
        const memoKeys = memoRegistry.query(this);
        memoKeys.forEach(key => Reflect.get(this, key))
        /** Run initial effects after memo state is available. */
        const effectKeys = effectRegistry.query(this);
        effectKeys
            .map(key => Reflect.get(this, key))
            .filter(effect => effect instanceof Function)
            .forEach(effect => effect.call(this))
        /** Bind decor consumers before event and frame listeners. */
        const decorLoaderMap = decorConsumerRegistry.query(this);
        const decorKeys = [...decorLoaderMap.keys()];
        const decorConsumerTags = decorKeys.map(key => tagRegistry.query(this, key));
        decorConsumerTags.forEach(tag => decorService.bind(tag));
        /** Bind message consumers after all local initialization is done. */
        const eventLoaderMap = eventConsumerRegistry.query(this);
        const frameLoaderMap = frameConsumerRegistry.query(this);
        const eventKeys = [...eventLoaderMap.keys()];
        const frameKeys = [...frameLoaderMap.keys()];
        const eventConsumerTags = eventKeys.map(key => tagRegistry.query(this, key));
        const frameConsumerTags = frameKeys.map(key => tagRegistry.query(this, key));
        eventConsumerTags.forEach(tag => eventService.bind(tag));
        frameConsumerTags.forEach(tag => frameService.bind(tag));
        for (const key of hitchConsumerRegistry.query(this).keys()) {
            hitchService.bind(tagRegistry.query(this, key));
        }
    }

    /** Emit a hitch inline, or use the scheduling boundary for frames and events. */
    protected emit(hitch: Hitch): void;
    protected emit(frame: Frame): unknown;
    protected emit(event: Event): void;
    protected emit(target: Hitch | Frame | Event) {
        if (target instanceof Hitch) return hitchService.emit(this, target);
        return this.emitMessage(target);
    }

    @useAnime()
    @useStory()
    private emitMessage(target: Frame | Event) {
        if (target instanceof Frame) return frameService.emit(this, target);
        return eventResolver.register(this, target);
    }

    public get _internal() {
        return {
            init: this._init.bind(this),
            mount: this.mount.bind(this),
            unmount: this.unmount.bind(this),
            reroute: this.reroute.bind(this)
        }
    }

    /** Return ancestors from the parent to the root, excluding this model. */
    @useMemo()
    public get ascendants(): Model[] {
        const parent = this.parent;
        return parent ? [parent, ...parent.ascendants] : [];
    }

    @useMemo()
    public get descendants(): Model[] {
        const descendants: Model[] = [];
        this.children.forEach(child => {
            descendants.push(child);
            descendants.push(...child.descendants);
        });
        return descendants;
    }

    @useMemo()
    public get children(): Model[] {
        const children: Model[] = [];
        const iterators = childRegistry.query(this);
        iterators.forEach((iterator, key) => {
            children.push(...iterator(this, key));
        });
        return children;
    }

    @useDep()
    private _parent?: Model;
    @useMemo()
    public get parent() { return this._parent; }

    @useDep()
    private _root: Model = this;
    @useMemo()
    public get root() { return this._root; }

    /**
     * Attach this model to a parent and queue derived route refresh.
     *
     * `useChild()` calls this when a model becomes owned child state.
     *
     * @param parent - Parent model that now owns this child.
     * @returns Nothing.
     */
    @useAction()
    private mount(parent: Model) {
        if (this._parent) return;
        this._parent = parent;
        routeResolver.register(this);
    }

    /**
     * Detach this model from its parent and queue derived route refresh.
     *
     * `useChild()` calls this when a child is removed or replaced.
     *
     * @returns Nothing.
     */
    @useAction()
    private unmount() {
        if (!this._parent) return
        this._parent = undefined;
        routeResolver.register(this);
    }

    /**
     * Recompute nearest route ancestors, root, and descendant routes.
     *
     * `RouteResolver` calls this after mount/unmount changes. It updates route
     * fields for this model and all descendants.
     *
     * @returns Nothing.
     */
    private reroute() {
        /** Resolve each route property to the nearest matching ancestor. */
        const routes = routeRegistry.query(this);
        routes.forEach((RouteCtor: Function, key: string) => {
            let ancestor: Model | undefined = this;
            while (ancestor) {
                if (ancestor instanceof RouteCtor) break;
                ancestor = ancestor.parent;
            }
            Reflect.set(this, key, ancestor);
        });
        /** Recompute root from the parent chain after route links update. */
        let root: Model = this;
        while (root.parent) root = root.parent;
        this._root = root;
        refResolver.register(this);
        /** Propagate route changes through the mounted subtree. */
        this.children.forEach((child: Model) => child.reroute());
    }
}
