import { effectResolver } from "./effect-resolver";
import { eventProducerResolver } from "../event/event-producer-resolver";
import { frameProducerResolver } from "../frame/frame-producer-resolver";
import { decorProducerResolver } from "../decor/decor-producer-resolver";
import type { Model } from "../model";
import type { Constructor } from "../types";

/**
 * Coordinates action boundaries and flushes action-scoped work.
 */
export class ActionManager {
    private _pending = false;

    /**
     * Execute one action and flush action-scoped resolvers at the boundary.
     *
     * Nested actions reuse the outer action. Pending work is flushed after the
     * outermost handler finishes, including work queued during a resolve round.
     *
     * @param handler - Operation that may mutate dependency-backed state.
     * @returns The handler result.
     */
    public launch(handler: () => unknown) {
        if (this._pending) return handler();
        this._pending = true;
        try {
            const output = handler();
            this.resolve();
            return output;
        } finally {
            this._pending = false;
        }
    }

    /** Wrap construction in an action and flush after the constructor returns. */
    public delegate<T extends Model>(ModelCtor: Constructor<Model>): Constructor<T> {
        const that = this;
        return {
            [ModelCtor.name]: class extends ModelCtor {
                constructor(...params: any[]) {
                    if (that._pending) {
                        super(...params);
                        return;
                    }
                    that._pending = true;
                    try {
                        super(...params);
                        that.resolve();
                    } finally {
                        that._pending = false;
                    }
                }
            }
        }[ModelCtor.name] as Constructor<T>;
    }

    /** Report whether another action resolve round has pending work. */
    protected precheck() {
        return decorProducerResolver.check() ||
            effectResolver.check() ||
            eventProducerResolver.check() ||
            frameProducerResolver.check();
    }

    /**
     * Flush work that should happen after user state mutation settles.
     *
     * Recompute decor, run effects, then produce change signals.
     * Drain successive rounds within the action that scheduled them.
     *
     * @returns Nothing.
     */
    private resolve() {
        while (this.precheck()) {
            decorProducerResolver.resolve();
            effectResolver.resolve();
            eventProducerResolver.resolve();
            frameProducerResolver.resolve();
        }
    }
}

export const actionManager = new ActionManager();
