import type { Model } from "../model";
import type { Tag } from "../tag/tag-registry";

/** Reverse index of the source/type pairs to remove when a consumer rebinds. */
class HitchProducerManager {
    private readonly _links = new WeakMap<Tag, Map<Model, Set<Function>>>();

    public add(tag: Tag, source: Model, type: Function) {
        const sources = this._links.get(tag) ?? new Map<Model, Set<Function>>();
        const types = sources.get(source) ?? new Set<Function>();
        types.add(type);
        sources.set(source, types);
        this._links.set(tag, sources);
    }

    public query(tag: Tag) { return this._links.get(tag); }
    public remove(tag: Tag) { this._links.delete(tag); }
}

export const hitchProducerManager = new HitchProducerManager();
