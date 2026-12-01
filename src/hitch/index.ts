/** A synchronous extension point explicitly emitted by a model. */
export abstract class Hitch<P = unknown> {
    protected readonly _brand = Symbol('hitch');

    constructor(public readonly detail: P) {}
}
