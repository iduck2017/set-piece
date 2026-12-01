import type { Hitch } from ".";
import { depCollector } from "../dep/dep-collector";
import { hitchManager } from "../dep/dep-consumer-manager";
import { tagRegistry } from "../tag/tag-registry";
import type { Model } from "../model";
import type { Constructor } from "../types";

export type HitchConsumerLoader<I extends Model = Model, H extends Hitch = Hitch> =
    (self: I) => [Model | Array<Model | undefined> | undefined, Constructor<H>] | undefined;

type Loaders = Map<string, HitchConsumerLoader<any>[]>;

/** Consumer methods can have multiple loaders, including inherited ones. */
class HitchConsumerRegistry {
    private readonly _loaders = new WeakMap<Model, Loaders>();

    public register(prototype: Model, key: string, loader: HitchConsumerLoader<any>) {
        const methods = this._loaders.get(prototype) ?? new Map<string, HitchConsumerLoader<any>[]>();
        const loaders = methods.get(key) ?? [];
        loaders.push((self: Model) => {
            const tag = tagRegistry.query(self, key);
            depCollector.init(tag);
            try {
                const selection = loader(self);
                hitchManager.collect(tag);
                return selection;
            } finally {
                depCollector.clear(tag);
            }
        });
        methods.set(key, loaders);
        this._loaders.set(prototype, methods);
    }

    public query(model: Model) {
        const methods: Loaders = new Map();
        let prototype = Object.getPrototypeOf(model);
        while (prototype) {
            this._loaders.get(prototype)?.forEach((loaders, key) => {
                const inherited = methods.get(key) ?? [];
                methods.set(key, inherited.concat(loaders));
            });
            prototype = Object.getPrototypeOf(prototype);
        }
        return methods;
    }
}

export const hitchConsumerRegistry = new HitchConsumerRegistry();
