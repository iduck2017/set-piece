/**
 * Base payload for business events dispatched through story boundaries.
 */
export abstract class Event<P = any> {
    protected readonly _brand = Symbol('event');

    public readonly detail: P;
    /**
     * Store the event payload passed by the producer.
     *
     * @param detail - Payload delivered to event consumers.
     */
    constructor(detail: P) {
        this.detail = detail;
    }
}

/**
 * Property change with the batch's first previous value and emitted next value.
 */
export abstract class DiffEvent<T = any> extends Event<{ prev: T; next: T }> {}
