import { Decor } from "../src/decor";
import { useDep } from "../src/hooks/use-dep";
import { Model } from "../src/model";
import { useModel } from "../src/hooks/use-model";
import { useStore } from "../src/hooks/use-store";
import { useDecorConsumer } from "../src/hooks/use-decor-consumer";
import { useDecorProducer } from "../src/hooks/use-decor-producer";
import { useState } from "../src/hooks/use-state";
import { storeService } from "../src/store/store-service";

class AttackDecor extends Decor<number> {
    private _result = this._origin;
    public get result() { return this._result; }
    public set result(value: number) { this._result = value; }
}

class GuardDecor extends Decor<boolean> {
    private _result = this._origin;
    public get result() { return this._result; }
    public set result(value: boolean) { this._result = value; }
}

@useStore('decor-monster')
@useModel()
class MonsterModel extends Model {
    @useDecorProducer(() => AttackDecor)
    @useState()
    private _attack = 100;

    public get attack() { return this._attack; }

    @useDep()
    private _buff = 10;
    public get buff() { return this._buff; }
    public set buff(value: number) { this._buff = value; }

    @useDecorConsumer((self: MonsterModel) => [self, AttackDecor])
    private handleAttack(decor: AttackDecor) {
        if (this.buff < 0) {
            decor.result = 0;
            return;
        }
        decor.result += this.buff;
    }
}

@useStore('decor-guard')
@useModel()
class GuardModel extends Model {
    @useDecorProducer(() => GuardDecor)
    @useState()
    private _active = true;

    public get active() { return this._active; }

    @useDep()
    private _blocked = false;
    public get blocked() { return this._blocked; }
    public set blocked(value: boolean) { this._blocked = value; }

    @useDecorConsumer((self: GuardModel) => [self, GuardDecor])
    private handleGuard(decor: GuardDecor) {
        if (this.blocked) decor.result = false;
    }
}

describe('decor', () => {
    it('applies and refreshes decor producers', () => {
        const monster = new MonsterModel();

        expect(monster.attack).toBe(110);

        monster.buff = 20;
        expect(monster.attack).toBe(120);

        monster.buff = -1;
        expect(monster.attack).toBe(0);
    });

    it('persists the original state across repeated loads', () => {
        let monster = new MonsterModel();
        expect(monster.attack).toBe(110);

        for (let cycle = 0; cycle < 2; cycle += 1) {
            const saved = JSON.parse(JSON.stringify(storeService.save(monster)));
            expect(saved._attack).toBe(100);

            const loaded = storeService.load(saved);
            if (!(loaded instanceof MonsterModel)) {
                throw new Error('Expected a restored MonsterModel.');
            }
            monster = loaded;
            expect(monster.attack).toBe(110);
        }
    });

    it('applies boolean decor producers', () => {
        const guard = new GuardModel();

        expect(guard.active).toBe(true);

        guard.blocked = true;
        expect(guard.active).toBe(false);

        guard.blocked = false;
        expect(guard.active).toBe(true);
    });
});
