import type { Hitch } from "../hitch";
import { hitchConsumerRegistry, type HitchConsumerLoader } from "../hitch/hitch-consumer-registry";
import type { Model } from "../model";

/** Bind a method to hitches emitted by the selected model or models. */
export function useHitchConsumer<H extends Hitch, I extends Model>(loader: HitchConsumerLoader<I, H>) {
    return function(prototype: I, key: string, _descriptor: TypedPropertyDescriptor<(hitch: H) => void>) {
        hitchConsumerRegistry.register(prototype, key, loader);
    }
}
