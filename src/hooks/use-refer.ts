import type { Model } from "../model";
import { refRegistry } from "../ref/ref-registry";
import type { TypedPropertyDecorator } from "../types";

export type RefList = Array<Model | undefined>

/** Mark model references for UUID-based serialization. */
export function useRefer<
    M extends Model & Record<string, any>,
    K extends string
>():
    undefined extends M[K] ?
        M[K] extends Model | undefined ?
            TypedPropertyDecorator<M, K> :
            M[K] extends RefList | undefined ?
                TypedPropertyDecorator<M, K> :
                TypedPropertyDecorator<never, never> :
    TypedPropertyDecorator<never, never>  {
    return function(prototype: M, key: K) {
        refRegistry.register(prototype, key);
    }
}
