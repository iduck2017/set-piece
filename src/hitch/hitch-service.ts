import type { Hitch } from ".";
import type { Model } from "../model";
import type { Tag } from "../tag/tag-registry";
import { hitchConsumerRegistry } from "./hitch-consumer-registry";
import { hitchConsumerManager } from "./hitch-consumer-manager";
import { hitchProducerManager } from "./hitch-producer-manager";

class HitchService {
    public bind(tag: Tag) {
        const loaders = hitchConsumerRegistry.query(tag.target).get(tag.key) ?? [];
        for (const loader of loaders) {
            const selection = loader(tag.target);
            if (!selection) continue;
            const [sources, type] = selection;
            for (const source of Array.isArray(sources) ? sources : [sources]) {
                if (!source) continue;
                hitchConsumerManager.add(source, type, tag);
                hitchProducerManager.add(tag, source, type);
            }
        }
    }

    public unbind(tag: Tag) {
        hitchProducerManager.query(tag)?.forEach((types, source) => {
            for (const type of types) hitchConsumerManager.remove(source, type, tag);
        });
        hitchProducerManager.remove(tag);
    }

    /** Take a snapshot of the bound handlers and invoke them synchronously. */
    public emit(source: Model, hitch: Hitch) {
        for (const tag of hitchConsumerManager.query(source, hitch)) {
            const handler = Reflect.get(tag.target, tag.key);
            if (typeof handler === "function") handler.call(tag.target, hitch);
        }
    }
}

export const hitchService = new HitchService();
