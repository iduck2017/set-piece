import { depCollector } from "./dep-collector";
import { DepManager, depManager } from "./dep-manager";
import { Tag } from "../tag/tag-registry";

/**
 * Stores dependency-to-consumer links for resolver lookups.
 */
export class DepConsumerManager {
    private _links: WeakMap<Tag, Tag[]> = new WeakMap();

    constructor(private readonly _reverse = depManager) {}

    /** Drop the edges collected by this consumer before refreshing its binding. */
    public unbind(tag: Tag) {
        for (const dep of this._reverse.query(tag)) this.remove(dep, tag);
        this._reverse.remove(tag);
    }

    /**
     * Find all consumers affected by one or more changed dependency tags.
     *
     * This forward map is queried by resolvers after reactive state changes.
     *
     * @param target - One changed dependency tag or a list of changed tags.
     * @returns Unique consumer tags that depend on the changed dependency tags.
     */
    public query(depTag: Tag): Tag[]
    public query(depTags: Tag[]): Tag[]
    public query(target: Tag | Tag[]): Tag[] {
        if (!(target instanceof Array)) return this.query([target]);
        const tags: Tag[] = [];
        target.forEach((depTag) => {
            const consumerTags = this._links.get(depTag);
            consumerTags?.forEach(consumerTag => {
                if (tags.includes(consumerTag)) return;
                tags.push(consumerTag);
            })
        })
        return tags;
    }

    /**
     * Connect one dependency tag to one consumer tag.
     *
     * @param depTag - Dependency tag read by a consumer.
     * @param depConsumerTag - Consumer tag that read the dependency.
     * @returns Nothing.
     */
    public add(depTag: Tag, depConsumerTag: Tag) {
        const consumerTags = this._links.get(depTag) ?? [];
        if (consumerTags.includes(depConsumerTag)) return;
        consumerTags.push(depConsumerTag);
        this._links.set(depTag, consumerTags);
    }

    /**
     * Remove one consumer from a dependency or clear the dependency entry.
     *
     * @param depTag - Dependency tag whose consumers should be updated.
     * @param depConsumerTag - Optional consumer to remove. When omitted, all
     * consumers for the dependency are removed.
     * @returns Nothing.
     */
    public remove(depTag: Tag, depConsumerTag?: Tag) {
        if (!depConsumerTag) return this._links.delete(depTag);
        const consumerTags = this._links.get(depTag) ?? [];
        const index = consumerTags.indexOf(depConsumerTag);
        if (index === -1) return;
        consumerTags.splice(index, 1);
        this._links.set(depTag, consumerTags);
    }

    /**
     * Commit collected dependencies into both forward and reverse maps.
     *
     * This is called after a consumer loader, memo getter, effect, or decor
     * handler finishes and the collector has recorded its reads.
     *
     * @param depConsumerTag - Consumer tag whose collected dependencies commit.
     * @returns Nothing.
     */
    public collect(depConsumerTag: Tag) {
        const depTags = depCollector.query(depConsumerTag);
        const index = depTags.indexOf(depConsumerTag);
        if (index >= 0) depTags.splice(index, 1);
        depTags.forEach(depTag => {
            this.add(depTag, depConsumerTag);
            this._reverse.add(depConsumerTag, depTag);
        })
        depCollector.clear(depConsumerTag);
    }
}

/* A method can select different sources for its hitch and event decorators. */
export const hitchManager = new DepConsumerManager(new DepManager());
export const eventManager = new DepConsumerManager();
export const memoManager = new DepConsumerManager();
export const effectManager = new DepConsumerManager();
export const decorManager = new DepConsumerManager();
export const frameManager = new DepConsumerManager();
