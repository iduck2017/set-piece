import type { Hitch } from ".";
import type { Model } from "../model";
import type { Tag } from "../tag/tag-registry";

/** Index consumer methods by source model and exact hitch type. */
class HitchConsumerManager {
    private readonly _links = new WeakMap<Model, Map<Function, Set<Tag>>>();

    public add(source: Model, type: Function, tag: Tag) {
        const types = this._links.get(source) ?? new Map<Function, Set<Tag>>();
        const tags = types.get(type) ?? new Set<Tag>();
        tags.add(tag);
        types.set(type, tags);
        this._links.set(source, types);
    }

    public remove(source: Model, type: Function, tag: Tag) {
        const types = this._links.get(source);
        const tags = types?.get(type);
        tags?.delete(tag);
        if (tags?.size === 0) types?.delete(type);
    }

    public query(source: Model, hitch: Hitch) {
        return Array.from(this._links.get(source)?.get(hitch.constructor) ?? []);
    }
}

export const hitchConsumerManager = new HitchConsumerManager();
