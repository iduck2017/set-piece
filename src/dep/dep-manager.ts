
import { Tag } from "../tag/tag-registry";

/**
 * Stores reverse consumer-to-dependency links.
 */
export class DepManager {
    private _links: WeakMap<Tag, Tag[]> = new WeakMap();

    /**
     * Return the dependency tags currently owned by a consumer tag.
     *
     * @param depConsumerTag - Consumer tag to inspect.
     * @returns Dependency tags currently connected to the consumer.
     */
    public query(depConsumerTag: Tag) {
        return this._links.get(depConsumerTag) ?? [];
    }

    /**
     * Record that a consumer tag depends on a dependency tag.
     *
     * This is the reverse map used when a consumer is unbound and all of its
     * old dependency edges need to be removed.
     *
     * @param depConsumerTag - Consumer tag that owns the dependency.
     * @param tag - Dependency tag read by the consumer.
     * @returns Nothing.
     */
    public add(depConsumerTag: Tag, tag: Tag) {
        const tags = this._links.get(depConsumerTag) ?? [];
        if (tags.includes(tag)) return;
        tags.push(tag);
        this._links.set(depConsumerTag, tags);
    }

    /**
     * Remove one dependency or all dependencies owned by a consumer tag.
     *
     * @param depConsumerTag - Consumer tag to update.
     * @param tag - Optional dependency tag to remove. When omitted, all edges
     * for the consumer are removed.
     * @returns Nothing.
     */
    public remove(depConsumerTag: Tag, tag?: Tag) {
        const tags = this._links.get(depConsumerTag) ?? [];
        if (!tag) return this._links.delete(depConsumerTag);
        const index = tags.indexOf(tag);
        if (index === -1) return;
        tags.splice(index, 1);
        this._links.set(depConsumerTag, tags);
    }
}

export const depManager = new DepManager();
