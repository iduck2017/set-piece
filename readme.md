# set-piece

`set-piece` 是一个以 `Model` 为中心的 TypeScript 状态建模框架。它把普通对象组织成可追踪的模型树，并提供依赖收集、派生值、effect、decor、event、frame、hitch、父子关系、route 和 ref 等能力。

核心流程可以理解为：

```text
Model state changes
  -> dep tag is registered
  -> blink/action/story/anime boundaries collect work
  -> resolvers refresh memo, route, decor, event, frame, and effect
```

## Setup

项目使用 TypeScript decorator，需要开启：

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "useDefineForClassFields": false
  }
}
```

常用导入：

```ts
import {
  Model,
  Decor,
  Event,
  DiffEvent,
  Hitch,
  Frame,
  DiffFrame,
  useModel,
  useStore,
  useAction,
  useBlink,
  useStory,
  useDep,
  useState,
  useMemo,
  useEffect,
  useAnime,
  useChild,
  useRoute,
  useRef,
  useDecorConsumer,
  useDecorProducer,
  useEventConsumer,
  useEventProducer,
  useHitchConsumer,
  useFrameConsumer,
  useFrameProducer,
  storeService,
} from 'set-piece';
```

`Event`、`Hitch`、`Frame`、`Decor` 以及 `DiffEvent`、`DiffFrame` 都是抽象基类。使用时先派生具体的业务类型。

### 触发与订阅

在 `Model` 的方法里，用 `this.emit(实例)` 手动触发挂钩、事件或帧。

| 类型 | 手动触发后的派发时机 | 订阅方式 | 字段变化时自动触发 |
|---|---|---|---|
| `Hitch` | 立即调用当前绑定的处理方法，即使处于 Story 或 Anime 中 | `@useHitchConsumer` | 仅手动触发 |
| `Event` | 最外层 Story 的同步方法返回后，按发送顺序派发 | `@useEventConsumer` | 响应式字段配合 `@useEventProducer` 产生 `DiffEvent` |
| `Frame` | 最外层 Anime 完成后按步骤派发，同一步的处理方法可以并发执行 | `@useFrameConsumer` | 响应式字段配合 `@useFrameProducer` 产生 `DiffFrame` |

单独调用 `this.emit(event)` 时，框架会为这次调用建立 Story，监听器会在下一行业务代码执行前收到事件。用 `@useStory()` 包住整个业务方法，就能把其中显式发送的事件统一延后到方法末尾。

### 开发目录与命令

源码位于 `src/`，测试文件平铺在 `test/`，按 `store.test.ts`、`memo.test.ts` 等模块名称组织。构建使用 `tsconfig.json`，仅编译 `src/`；Jest 使用 `tsconfig.test.json`，包含源码和测试。

```sh
npm test -- --runInBand
npm run build
```

## Tag

框架内部会给每个 `model + key` 创建稳定的 `Tag`：

```text
counter.count      -> Tag(counter, "count")
counter.total      -> Tag(counter, "total")
view.handleChange  -> Tag(view, "handleChange")
```

`Tag` 是依赖系统的最小单位。字段读取、memo 重算、consumer 重新绑定，最终都会记录为 tag 之间的关系。普通业务代码通常不需要直接操作 tag。

### 实现方式

框架使用 `WeakMap<Model, Map<string, Tag>>` 为每个实例字段缓存唯一的 `Tag`，再用以 `Tag` 为 key 的弱引用表保存字段值和各种依赖关系。装饰器、resolver 和 manager 之间不直接使用字符串定位状态，而是传递稳定的 `Tag` 对象。

### 模块职责

- `Tag`：表示一个稳定的 `model + key` 状态槽。
- `TagRegistry`：创建并缓存 model 字段对应的唯一 `Tag`。
- `TagDelegator`：以 `Tag` 为 key 保存装饰字段的底层值。

## Blink

`blink` 用于快速同步 dep 变化导致的计算值更新，并维护模型关系和 consumer 绑定。顺序是：

```text
modelResolver.resolve()
routeResolver.resolve()
memoResolver.resolve()
refResolver.resolve()
decorConsumerResolver.resolve()
eventConsumerResolver.resolve()
frameConsumerResolver.resolve()
hitchConsumerResolver.resolve()
```

多数情况下不需要手动使用 blink。`@useDep()` 写入、model 构造和 consumer 绑定等内部流程会自动进入 blink；需要显式建立同步收敛边界时，可以使用 `@useBlink()`。

`useBlink` 已从包入口导出。显式包裹一组写入时，依赖刷新等待最外层同步方法返回，因此方法中途读取已缓存的 memo 可能得到旧值。Blink 不等待 Promise 或 `await` 后的操作。

### 实现方式

`useBlink` 用 `BlinkManager.launch()` 包装方法。manager 使用 `_pending` 合并嵌套 blink，最外层 handler 完成后，通过 `while (precheck())` 按固定顺序反复调用各 resolver，直到队列全部清空。整个循环期间 `_pending` 保持为 `true`，resolver 产生的新登记留在队列中，由尚未执行的 resolver 或下一轮处理；`resolve()` 直接执行一轮队列处理。模型构造由 `BlinkManager.delegate()` 建立 blink 边界，并在内部调用 `ActionManager.delegate()` 添加外层 action 包装，因此整个构造过程和 blink 刷新都位于 action 内。

### 模块职责

- `useBlink`：为方法建立可嵌套的同步收敛边界。
- `BlinkManager`：检查并按顺序协调所有 blink resolver。
- `ModelResolver`：初始化新创建的 model 或 view。
- `RouteResolver`：刷新 model 子树的 route 和 root。
- `MemoResolver`：失效和重算派生值。
- `RefResolver`：消费 reroute 登记的队列，保留引用，不执行自动脱钩。
- `DecorConsumerResolver`：重新绑定 decor consumer。
- `EventConsumerResolver`：重新绑定 event consumer。
- `HitchConsumerResolver`：重新绑定 hitch consumer。
- `FrameConsumerResolver`：重新绑定 frame consumer。

## Action

`action` 用于合并同一批业务变化，依次执行 effect、decor 重算和变化通知。顺序是：

```text
effectResolver.resolve()
decorProducerResolver.resolve()
eventProducerResolver.resolve()
frameProducerResolver.resolve()
```

普通响应式写入会通过 blink 自动进入 action；需要将多次状态修改作为一批业务操作结算时，可以用 `@useAction()` 包装业务方法。一个 action 内可以完成多个 blink，依赖计算和绑定在各自的 blink 中同步更新，业务结算留到 action 收尾。Action 同样只覆盖同步执行，不等待 `await` 后的操作。

### 实现方式

`useAction` 用 `ActionManager.launch()` 包装方法。manager 使用 `_pending` 合并嵌套 action，内层调用只执行 handler，最外层 handler 完成后通过 `precheck()` 检查是否有待处理任务，再依次处理 effect、decor producer、event producer 和 frame producer。`resolve()` 自身也包裹 `@useAction()`，因此一轮刷新期间新产生的 action 会复用当前边界；本轮结束后，若仍有任务，再进入下一轮，空队列时停止。`BlinkManager.launch()` 本身也接入 action，因此没有显式装饰器的单次字段写入仍会形成完整的 action 边界。

decor 重算在 action 阶段完成，结果变化会同步触发 blink 更新相关 memo 和绑定；若又登记了 effect，则由后续 action 轮次处理。

每轮先执行 effect，再重算 decor，所以 effect 可能先读到旧的 decor 缓存，随后因 decor 结果变化再次执行。Action 合并的是任务登记，不保证每个 effect 或变化通知在整个业务操作中只执行一次。

### 模块职责

- `useAction`：把一次或多次状态修改包裹成统一的副作用边界。
- `ActionManager`：在 action 结束后依次处理 effect、decor producer、event producer 和 frame producer。
- `EffectResolver`：重新执行依赖发生变化的 effect。
- `DecorProducerResolver`：重新计算 decor producer 的最终结果。
- `EventProducerResolver`：把字段变化转换成 diff event。
- `FrameProducerResolver`：把字段变化转换成 diff frame。

## Model

所有业务对象都继承 `Model`。

```ts
@useStore('todo')
@useModel()
class TodoModel extends Model {
  @useDep()
  public title = '';
}
```

`@useModel()` 把构造流程接入外层 action 和内层 blink，支持带必填参数的构造函数，业务模型和视图类都可以使用；`@useStore(code)` 单独登记持久化类型，要求构造函数支持无参调用。业务构造函数先完成，再由 `modelResolver` 初始化：

```text
new TodoModel()
  -> modelResolver.register(model)
  -> blink flush
  -> model._internal.init()
```

构造函数会将实例注册到 `finalizationRegistry`。随后初始化会做这些事情：

- 预热 memo getter
- 执行 effect 并收集依赖
- 绑定 decor consumer
- 绑定 event consumer
- 绑定 frame consumer
- 绑定 hitch consumer

### 实现方式

`@useModel()` 先为原始类添加实例注册逻辑，再用 `BlinkManager.delegate()` 包装构造和注册的完整过程；该方法内部通过 `ActionManager.delegate()` 将 action 包在 blink 外面。需要持久化时，在它上方添加 `@useStore(code)`；装饰器自下而上执行，因此 `StoreRegistry` 登记的是包装后的构造函数，与实例的构造函数一致。继承链上的注册都发生在同一个构造 blink 内，由 `ModelResolver` 按实例去重；blink 收尾时调用 `_internal.init()`，统一预热 memo、执行初始 effect 并建立 decor、event、frame、hitch 的运行时绑定。

例如 A、B 都使用 `@useModel()`，且 B 继承 A，`new B()` 会将同一个实例登记两次，但 `Set<Model>` 只保留一份。A、B 的字段初始化和构造函数全部完成后，才初始化这个 B 实例；若外层还有未结束的 blink，则继续等待外层收尾。这个去重仅针对待处理队列，不是实例终身只允许初始化一次的保护。

Action 和 Blink 的构造包装都在构造函数中直接调用 `super(...params)`，并通过各自的 `_pending` 复用已有边界。构造中的字段写入先登记变化，待整个构造链完成、blink 初始化和依赖刷新结束后，再结算 action。若构造外没有未结束的 blink/action，且没有其他写入，构造中将同一字段从 `undefined` 依次赋为 `3`、`4`，会合并为 `{ prev: undefined, next: 4 }`；自动 DiffEvent/Frame 发射前，自身 consumer 已完成初始化绑定。

初始化方法 `Model._init()` 通过 `_internal.init()` 调用，主动预热 memo、执行初始 effect 并建立绑定。构造期间的响应式赋值会登记 dep 变化；初始化建立依赖后，待处理的变化可能再次触发 memo 重算和 effect 执行。初始化与依赖刷新是独立入口，业务 effect 需要自行处理重复执行，具体见 Memo 和 Effect 章节。

### 模块职责

- `Model`：提供 uuid、消息发送、初始化入口以及 parent、root、children、descendants、ascendants 等模型树能力。
- `useModel`：包装模型构造过程，保留构造参数类型并接入初始化生命周期。
- `useStore`：登记 model code，要求 `Constructor<Model, undefined[]>`，返回原构造函数。
- `ModelResolver`：暂存新实例，在 blink 中调用模型初始化。
- `StoreRegistry`：维护 model code 与构造函数的双向映射。
- `finalizationRegistry`：使用 `FinalizationRegistry` 观察 model 被垃圾回收。

## Dep

`@useDep()` 标记一个可追踪字段。

```ts
@useStore('counter')
@useModel()
class CounterModel extends Model {
  @useDep()
  public count = 0;
}
```

字段被读取时，当前正在收集依赖的 consumer 会记录它。字段被写入时，框架会通知相关 resolver。

数组也会被代理，常见 mutation 会触发依赖更新：

```ts
@useDep()
public items: string[] = [];

this.items.push('a');
```

### 实现方式

`DepRegistry` 把字段改写为基于 `TagDelegator` 的 getter/setter：getter 向当前 `DepCollector` 报告读取，setter 包装数组、保存新值并调用 `DepService.register(tag, prev)`。字段赋值、memo 重算、decor 重算都传入已有的旧值；数组的原地 mutation 由 `DepDelegator` 在操作前保存浅拷贝，再通知依赖系统。

`DepService` 向 memo、effect 和各类 consumer resolver 传递变化的 Tag，同时向 event/frame producer resolver 传递 `prev`。两个 producer 队列分别保留同一 Tag 在本批次的首次旧值。

### 模块职责

- `useDep`：把字段或 getter 登记为可追踪依赖。
- `DepRegistry`：安装响应式 getter/setter，并记录依赖字段元数据。
- `DepDelegator`：代理数组 mutation 和下标操作，向依赖系统报告原地修改。
- `DepCollector`：在 memo、effect 或 loader 执行期间临时收集被读取的 Tag。
- `DepManager`：保存 consumer→dependency 的反向依赖边。
- `DepConsumerManager`：保存 dependency→consumer 的正向依赖边，并提交收集结果。
- `DepService`：把一个字段变更分发给所有相关 resolver。

## State

`@useState()` 标记需要持久化的普通响应式状态，也可用于 decor producer 的原始值字段。它提供依赖追踪和存储字段注册，不会单独产生 decor、event 或 frame。仅使用 `@useDep()` 的字段不会自动保存。

```ts
class MonsterModel extends Model {
  @useDecorProducer(() => AttackDecor)
  @useState()
  private _attack = 100;

  public get attack() {
    return this._attack;
  }
}
```

### 实现方式

`useState` 同时调用 `DepRegistry.register()` 和 `StateRegistry.register()`。字段读写使用 dep getter/setter、依赖收集和变更分发流程；`StateRegistry` 记录字段 key，并沿构造函数继承链查询，供 `StoreService` 保存和恢复状态。

### 模块职责

- `useState`：把普通状态字段登记到依赖系统和持久化元数据中。
- `StateRegistry`：记录 state 字段 key，支持继承查询和去重。
- `DepRegistry`：复用与 `useDep` 相同的响应式字段实现。
- `DepService`：把 state 变化通知给 memo、effect 和各类 producer/consumer resolver。

## Store

`storeService.save(model)` 返回普通配置对象，`load(config)` 根据最外层的
`type` 创建模型，返回 `Model | undefined`。需要 JSON 字符串时，显式调用
`JSON.stringify()` 和 `JSON.parse()`。

| 字段装饰器 | 保存形式 | 恢复方式 |
| --- | --- | --- |
| `@useState()` | 字段原值 | 通过 setter 赋值 |
| `@useChild()` | 子模型配置或配置数组 | 递归创建模型并通过 setter 挂载 |
| `@useRef()` | UUID 或 UUID 数组 | 整棵树创建完成后查找实例并绑定 |

三种 registry 都支持继承字段。保存的 key 是装饰器所在的字段名，例如
`_title`，而不是公开 getter 的名字 `title`。普通字段、仅使用 `useDep`
的字段以及 memo 不会自动保存。

```ts
@useStore('store-item')
@useModel()
class ItemModel extends Model {
  @useState()
  private _title = '';
  public get title() { return this._title; }
  public set title(value: string) { this._title = value; }
}

@useStore('store-board')
@useModel()
class BoardModel extends Model {
  @useChild()
  private _items: ItemModel[] = [];
  public get items() { return this._items; }

  @useRef()
  private _selected?: ItemModel;
  public get selected() { return this._selected; }

  public add(item: ItemModel) {
    this._items.push(item);
    this._selected = item;
  }
}

const board = new BoardModel();
const item = new ItemModel();
item.title = 'Write docs';
board.add(item);

const config = storeService.save(board);
const json = JSON.stringify(config);
const restored = storeService.load(JSON.parse(json));

if (restored instanceof BoardModel) {
  restored !== board; // true
  restored.uuid === board.uuid; // true
  restored.items[0] !== item; // true
  restored.selected === restored.items[0]; // true
}
```

配置结构如下，UUID 以示例值表示：

```json
{
  "uuid": "board-1",
  "type": "store-board",
  "_items": [
    {
      "uuid": "item-1",
      "type": "store-item",
      "_title": "Write docs"
    }
  ],
  "_selected": "item-1"
}
```

### 实现方式

`load()` 在一个 blink 中完成两个阶段，单次调用只维护一个
`Map<string, Model>`：

1. `create()` 根据 code 无参构造模型，恢复 UUID 和 state，递归恢复
   child。state 和 child 都通过 `Reflect.set()` 写入，保留响应式和挂载逻辑。
2. `bind()` 再遍历配置，通过 Map 解析 ref。此时所有持久化子模型都已创建，
   可以绑定父节点、兄弟节点、自身以及重复引用。

两个阶段完成后，在 blink 收尾时统一进行初始化和依赖刷新，再处理外层 action 队列。每次 `load()` 使用独立的 Map，不会绑定到上一次加载的实例。若调用方已有未结束的 blink 或 action，则复用对应的外层边界。

存档保存业务字段和引用 UUID，不保存 memo 缓存、依赖网络或 resolver 队列。恢复会重新执行初始 effect，并可能因恢复字段登记的变化再次执行。需要避免重复施加加成等业务操作时，应持久化“已应用”的状态，并在 effect 中判断是否需要修改。例如 Buff 用 `@useRef()` 保存已应用加成的 Monster，恢复后它与 `parent` 指向同一实例时直接返回。保存应在业务 action 完成后进行，引用目标必须包含在本次恢复的模型树中。

### 当前行为

- 模型及其子模型需要通过 `@useStore(code)` 注册，构造函数需支持无参调用；将 `@useStore(code)` 写在 `@useModel()` 上方。
- UUID 原样恢复。code 应保持唯一，同一份模型树配置中的 UUID 也应唯一。
- 最外层配置无效或类型未注册时，`load()` 返回 `undefined`。
  无效的子模型配置恢复为 `undefined`；这不是完整的 schema 校验。
- config 缺失的已注册字段会被赋为 `undefined`，覆盖构造默认值。
- ref 只解析本次生成的模型，找不到的 UUID 恢复为 `undefined`。
- child/ref 数组保留顺序、长度和空值位置。JSON 会把数组中的
  `undefined` 转成 `null`，加载时这些 child/ref 项恢复为 `undefined`。
- 空的单个 child 在保存时省略。state/ref 字段的 `undefined` 值会被
  `JSON.stringify()` 省略。
- state 按原值保存，不做深拷贝或特殊类型转换。JSON 存档应使用可被 JSON
  表达的数据；不会自动恢复 `Date`、`Map` 或其他自定义类实例。

### Copy

`Model.copy(): this | undefined` 复用 `save()` 和 `load()`，返回具体子类类型：

```ts
const copied = board.copy(); // BoardModel | undefined
if (copied) {
  copied !== board; // true
  copied.selected === copied.items[0]; // true
}
```

copy 创建新的模型和 child 实例，并把树内 ref 绑定到副本。它保留原 UUID，
不会生成新身份；state 中的对象和数组不会深拷贝，仍可能共享底层数据。
加载失败或产物不属于当前构造函数类型时返回 `undefined`。

### 模块职责

- `StoreRegistry`：维护 code 与最终包装后的模型构造函数的双向映射。
- `StateRegistry`：提供需要保存和恢复的 state 字段。
- `ChildRegistry`：提供 child 字段 key；保存时读取原字段以保留形状和空位。
- `RefRegistry`：提供最后绑定的 ref 字段。
- `StoreService`：协调保存、模型生成和引用绑定，不使用 entry registry
  或字段级 parser/generator。

## Memo

`@useMemo()` 标记 getter。框架会缓存 getter 结果，并自动收集 getter 读取过的依赖。

```ts
@useStore('counter')
@useModel()
class CounterModel extends Model {
  @useDep()
  public count = 1;

  @useMemo()
  public get double() {
    return this.count * 2;
  }
}

const counter = new CounterModel();
counter.double; // 2

counter.count = 3;
counter.double; // 6
```

memo 的失效和重算发生在 blink 阶段。如果 memo 输出变化，它会继续通知依赖它的下游。

### 实现方式

`MemoRegistry` 包装 getter，首次读取时开启依赖收集并把结果缓存在 `MemoDelegator`。依赖字段变化后，`MemoResolver` 根据依赖图找到受影响的 memo，解除旧依赖、清除缓存并重新读取 getter；只有新旧结果不同才继续通过 `DepService` 向下游传播。

`MemoResolver` 队列保存的是发生变化的依赖 Tag，受影响的 memo 到 `resolve()` 时才查询。每轮先取出并清空队列，重算产生的新变化留给后续轮次；例如已经建立依赖的 `A → B → C` 中，B、C 都是 memo，A 变化后先重算 B，下一轮重算 C，最后再处理 C 的变化登记。

### 构造期间的重复计算

`_init()` 会预热 memo，而构造期间的 dep 变化也已进入队列。例如响应式字段 `a` 在构造中被设为 `1`，memo `b = a + 1` 此前未被读取，收尾顺序是：

```text
构造期间：登记 a 变化
modelResolver：_init() 首次读取 b，得到 2，建立 a → b 的依赖
memoResolver：处理 a 的变化，清除 b 缓存，再计算得到 2
```

这个例子中 `b` 的 getter 执行两次，是首次计算加一次重算，并非 `_init()` 执行了两次。第二次结果相同只会阻止继续传播，不会省掉这次计算。

### 模块职责

- `useMemo`：登记需要缓存的派生 getter。
- `MemoRegistry`：包装 getter、收集依赖并维护 memo 字段元数据。
- `MemoDelegator`：按 memo Tag 缓存派生结果。
- `memoManager`：保存 dependency→memo 的依赖关系。
- `MemoResolver`：在 blink 中失效、重算 memo，并传播真实的输出变化。

## Effect

`@useEffect()` 声明 action 阶段执行的副作用。

```ts
@useStore('counter')
@useModel()
class CounterModel extends Model {
  @useDep()
  public count = 0;

  public records: number[] = [];

  @useEffect()
  private record() {
    this.records.push(this.count);
  }
}
```

effect 会在 model 初始化时执行一次并收集依赖。之后相关依赖变化时，effect 会在 action 收尾阶段重新执行。

构造赋值也会登记依赖变化。上例单独执行 `new CounterModel()` 时，初始化先调用 `record()`，随后构造 action 处理 `count = 0` 登记的变化，再调用一次，因此 `records` 为 `[0, 0]`。接着将 `count` 设为 `1`，记录变为 `[0, 0, 1]`。

EffectResolver 保存的是发生变化的依赖 Tag，在处理队列时才查找依赖它的 effect。初始化执行与队列刷新不互相去重；Action 合并任务登记，不保证 effect 只执行一次。框架不提供业务幂等性，增减数值、外部写入等操作需要由 effect 自行判断是否已经应用。`load()` 同样会初始化新模型，持久化场景也需要考虑重复执行。

### 实现方式

`EffectRegistry` 包装 effect 方法，每次执行前开启依赖收集。字段变化后，`EffectResolver` 从依赖图中找到受影响的方法，先解除旧依赖，再重新调用 effect 以收集新的动态依赖；`ActionManager` 保证这些调用发生在当前状态修改完成之后。

### 模块职责

- `useEffect`：登记响应式副作用方法。
- `EffectRegistry`：保存 effect 元数据并包装依赖收集逻辑。
- `effectManager`：保存 dependency→effect 的依赖关系。
- `EffectResolver`：在 action 阶段重绑依赖并重新执行受影响的 effect。
- `ActionManager`：合并嵌套 action，统一触发副作用阶段。

## Child

`@useChild()` 表示拥有关系。它会维护模型树，相关计算属性通过 `@useMemo()` 缓存并参与依赖传播：

| 属性 | 含义 |
| --- | --- |
| `parent` | 直接父节点，根节点为 `undefined` |
| `root` | 所属树的根节点，独立模型为自身 |
| `children` | 所有 child 字段中的直接子节点 |
| `descendants` | 按子节点顺序深度优先展开的所有后代，不包含自身 |
| `ascendants` | 从父节点到根节点的祖先列表，不包含自身；根节点为空数组 |

effect、memo 和 consumer 读取这些属性时会收集对应依赖。列表是缓存的计算结果，应通过 `@useChild()` 字段修改模型关系，不要直接修改返回数组。列表重算会创建新数组，比较结果引用时会被视为变化。

```ts
@useStore('todo-list')
@useModel()
class TodoListModel extends Model {
  @useChild()
  public todos: TodoModel[] = [];
}

const list = new TodoListModel();
const todo = new TodoModel();

list.todos.push(todo);

todo.parent === list; // true
list.children;        // [todo]
```

child 字段同时也是依赖字段，因此 child 变化会触发 memo、route 和 consumer 绑定刷新。

### 实现方式

`useChild` 为字段安装所有权 setter，并把数组交给 `ChildDelegator` 代理。单值替换或数组 mutation 会对移除项调用 `unmount()`、对新增项调用 `mount(parent)`；随后 parent、root、route 和整棵子树的派生状态通过 action/blink 自动刷新。

### 模块职责

- `useChild`：声明单个或数组形式的子模型所有权，并同时接入依赖系统。
- `ChildRegistry`：记录 child 字段及其子模型迭代器，供 `Model.children` 查询。
- `ChildDelegator`：代理数组 mutation，维护新增和移除模型的 mount/unmount。
- `Model.mount/unmount`：更新直接 parent，并登记 route 刷新。

## Route

`@useRoute()` 用来在当前 model 上保存某种祖先类型的引用。

```ts
@useStore('board')
@useModel()
class BoardModel extends Model {}

@useStore('card')
@useModel()
class CardModel extends Model {
  @useRoute(() => BoardModel)
  public readonly board?: BoardModel;
}
```

当 `CardModel` 被挂到某个 `BoardModel` 后，`card.board` 会指向最近的 `BoardModel` 祖先。挂载关系变化时，route 会进入 `routeResolver`，并在 blink 阶段统一刷新。

### 实现方式

`RouteRegistry` 保存字段对应的目标构造函数，并把 route 字段注册为依赖状态。mount/unmount 后，`RouteResolver` 暂存需要刷新的 model；blink 中的 `Model.reroute()` 从当前对象沿 parent 查找最近匹配实例，重新计算 root，再递归处理所有 children。

### 模块职责

- `useRoute`：声明字段需要引用的祖先模型类型。
- `RouteRegistry`：保存 route loader，并安装响应式字段。
- `RouteResolver`：合并需要 reroute 的 model，在 blink 中触发子树刷新。
- `Model.reroute`：计算 route、root，并向 descendants 传播树变化。

## Ref

`@useRef()` 表示普通引用关系，不是拥有关系。

```ts
@useStore('user')
@useModel()
class UserModel extends Model {}

@useStore('task')
@useModel()
class TaskModel extends Model {
  @useRef()
  public assignee?: UserModel;
}
```

`useRef` 提供响应式引用和 UUID 持久化；反向引用表及相关维护逻辑暂时注释停用。引用双方可以属于不同的模型树；卸载、换父节点或 root 改变时，引用保持原值。需要解除引用时，由业务代码显式赋值为 `undefined` 或从引用数组中移除。

保存时只记录目标 UUID，不递归保存引用目标。加载只解析本次创建的模型树，目标不在这棵树中时，引用恢复为 `undefined`。运行时保留跨树引用与存档恢复的查找范围是两个独立规则。

```text
useChild = ownership, updates parent/root/children
useRef   = reference, reactive values and UUID persistence
```

### 实现方式

`useRef` 为字段安装引用 setter。数组由 `RefDelegator` 代理，保留 mutation 的 action 包装；`RefConsumerRegistry` 及字段赋值、数组 mutation 中的反向引用维护逻辑已暂时注释。`RefResolver` 接收 reroute 登记并在 blink 中清空队列，不修改引用值。

### 模块职责

- `useRef`：声明非所有权引用，并让引用字段同时具备依赖能力。
- `RefRegistry`：记录每种 model 声明的 ref 字段，供存档保存 UUID 和恢复引用。
- `RefConsumerRegistry`：反向引用表实现已暂时注释停用。
- `RefDelegator`：代理 ref 数组 mutation，保留 action 包装，反向引用维护已暂时注释。
- `RefResolver`：消费 reroute 队列，不执行自动脱钩。

## Decor

`Decor<T>` 用来把一个原始值交给一组 consumer 修饰，最后把修饰后的结果作为属性读取值。框架只提供通用抽象基类，子类自行实现 `result` 和修改规则。下面的业务类提供 setter，允许 consumer 直接修改当前结果：

```ts
class AttackDecor extends Decor<number> {
  private _result = this._origin;
  public get result() { return this._result; }
  public set result(value: number) { this._result = value; }
}
```

生产 decor：

```ts
class MonsterModel extends Model {
  @useDecorProducer(() => AttackDecor)
  @useState()
  private _attack = 100;

  public get attack() {
    return this._attack;
  }
}
```

消费 decor：

```ts
class BuffModel extends Model {
  @useDep()
  public value = 10;

  @useDecorConsumer((self: BuffModel) => [self.target, AttackDecor])
  private handleAttack(decor: AttackDecor) {
    decor.result += this.value;
  }
}
```

decor producer 的原始值或 consumer 绑定变化时会进入 `decorProducerResolver`，在 action 阶段、effect 之后重算。decor consumer 的 loader 或 handler 依赖变化时会进入 `decorConsumerResolver`，在 blink 阶段重新绑定并登记 producer 重算。已有缓存的 decor 字段在 action 收尾前可能仍返回旧结果；无缓存时，getter 仍会直接计算。

### 实现方式

producer getter 会用原始值创建业务 `Decor`，由 `DecorService` 找到绑定的 consumer 并依次修改 decor，最终结果缓存在 `DecorProducerDelegator`。consumer 的 loader 和 handler 都会收集 dep 依赖，登记在同一个 consumer Tag 下；正反两个 manager 另行保存 producer、Decor 类型与 consumer 的绑定。任一部分依赖变化都会触发 consumer 解绑和重新绑定，并登记 producer 重算；loader 的依赖在重绑时收集，handler 的依赖在 producer 重算、执行 handler 时重新收集。

### 模块职责

- `Decor<T>`：承载原始值和目标 model，由子类实现最终结果与修改规则。
- `DecorProducerRegistry`：包装 producer 字段，创建 Decor、执行组合并登记 producer 类型。
- `DecorProducerDelegator`：缓存每个 producer Tag 的 decor 结果。
- `DecorProducerResolver`：定位失效 producer，清缓存重算，并传播最终结果变化。
- `DecorConsumerRegistry`：保存 consumer loader，并收集 loader 和 handler 的动态依赖。
- `DecorConsumerManager`：保存 producer+Decor 类型→consumer Tag 的正向绑定。
- `DecorProducerManager`：保存 consumer Tag→producer+Decor 类型的反向绑定。
- `DecorConsumerResolver`：依赖变化后解除旧关系并重新运行 consumer loader。
- `DecorService`：建立/解除双向绑定，并把 Decor 派发给匹配的 consumer。

## Event

`Event` 适合表达业务事件。`emit` 接收一个 event 实例。

```ts
class PingEvent extends Event<{ message: string }> {}

this.emit(new PingEvent({ message: 'hello' }));
```

监听事件：

```ts
@useStore('ping')
@useModel()
class PingModel extends Model {
  @useRef()
  public target?: PongModel;

  @useEventConsumer((self: PingModel) => [self.target, PingEvent])
  private handlePing(event: PingEvent) {
    this.target!.count += 1;
  }
}
```

consumer loader 会收集依赖。上面的 `self.target` 变化时，event consumer 会在 blink 阶段重新绑定。

也可以用 `@useEventProducer()` 把字段变化自动变成 event：

```ts
class CountChangedEvent extends DiffEvent<number> {}

@useStore('counter')
@useModel()
class CounterModel extends Model {
  @useEventProducer(() => CountChangedEvent)
  @useDep()
  public count = 0;
}
```

例如同一批次内字段从 `1 → 2 → 3`，event producer 会在 action 阶段发出：

```ts
new CountChangedEvent({ prev: 1, next: 3 })
```

`DiffEvent<T>` 携带 `{ prev: T, next: T }`。同一个 Tag 在 producer 队列的一批登记中，只保留第一次变化前的 `prev`，后续登记不覆盖；`next` 在创建事件时读取。队列取出并清空后，新变化属于下一批。首次赋值前的旧值可能是 `undefined`，需要处理这类通知时应将 `undefined` 纳入业务事件的泛型。

数组的 `prev`、`next` 都保存浅拷贝，保留当时的元素排列；元素对象仍共享引用，不做深拷贝。

### 实现方式

consumer loader 在初始化和依赖变化时运行，正反两个 manager 保存 producer、Event 类型与 handler Tag 的绑定。`EventService` 根据 producer 和 event 构造函数找到 handler 并同步调用；字段 producer 则由 `EventProducerResolver` 在 action 末尾创建携带 `{ prev, next }` 的 diff event。显式 event 的派发边界由 Story 负责。

### 模块职责

- `Event/DiffEvent`：定义普通业务 event 和字段变化 event。
- `EventConsumerRegistry`：保存 consumer loader，并收集其动态依赖。
- `EventConsumerManager`：保存 producer+Event 类型→consumer Tag 的正向绑定。
- `EventProducerManager`：保存 consumer Tag→producer+Event 类型的反向绑定。
- `EventConsumerResolver`：依赖变化后重新绑定 consumer。
- `EventProducerRegistry`：记录字段 producer 对应的 DiffEvent 构造函数。
- `EventProducerResolver`：在 action 末尾把字段变化转换成 diff event。
- `EventService`：维护运行时绑定并同步调用匹配的 event handler。

## Story

`@useStory()` 让显式发送的 Event 在最外层 Story 的同步方法返回后按登记顺序派发。嵌套 Story 共享事件队列。

```ts
class PingEvent extends Event<{ records: string[] }> {}

@useStory()
public ping(records: string[]) {
  this.emit(new PingEvent({ records }));
  records.push('after emit');
}
```

`Model.emit()` 调用 `EventResolver.register()` 登记显式 Event。最外层 `EventResolver.launch()` 在方法返回后按登记顺序交给 `EventService` 派发。

## Hitch

`Hitch` 表示业务流程中显式触发的挂钩。`this.emit(hitch)` 在当前调用栈里调用已绑定的处理方法，在 Story 和 Anime 内也是如此。

```ts
class BeforeAttack extends Hitch<{ damage: number }> {}

@useModel()
class Fighter extends Model {
  private _lastDamage = 0;

  @useHitchConsumer((self: Fighter) => [self, BeforeAttack])
  private recordDamage(hitch: BeforeAttack) {
    this._lastDamage = hitch.detail.damage;
  }

  public attack(damage: number) {
    this.emit(new BeforeAttack({ damage }));
    // Apply damage here.
  }
}
```

Hitch 和 Event 的订阅流程一一对应。两者都由 ConsumerRegistry 登记订阅方法并收集依赖，ConsumerManager 和 ProducerManager 分别记录正向和反向绑定。当选择目标所依赖的字段变化时，Blink 调用各自的 ConsumerResolver，通过 Service 解除旧绑定，再绑定新的目标模型或模型数组。

显式调用 `emit(hitch)` 时直接进入 `hitchService.emit`。显式调用 `emit(event)` 时由 Story 排队，再进入 `eventService.emit`。

## Frame

`Frame` 适合表达状态变化帧、动画帧或需要异步处理的消息。它和 Event 使用独立的类型与绑定表。

```ts
class CountFrame extends DiffFrame<number> {}

this.emit(new CountFrame({ prev: 0, next: 1 }));
```

也可以用 `@useFrameProducer()` 把字段变化自动变成 frame：

```ts
@useStore('counter')
@useModel()
class CounterModel extends Model {
  @useFrameProducer(() => CountFrame)
  @useDep()
  public count = 0;
}
```

监听 frame：

```ts
class CounterViewModel extends Model {
  @useRef()
  public counter?: CounterModel;

  @useFrameConsumer((self: CounterViewModel) => [self.counter, CountFrame])
  private async handleCount(frame: CountFrame) {
    console.log(frame.detail.prev, frame.detail.next);
  }
}
```

`DiffFrame<T>` 同样携带 `{ prev: T, next: T }`，保留本批次首次 `prev`，创建 frame 时读取 `next`。数组载荷保存浅拷贝，避免后续数组修改影响延后处理的 frame。Event 和 Frame 各自合并自己的 producer 队列；event handler 引起的新变化可能仍被合并到尚未结算的 Frame 批次中。

frame consumer 的 loader 也会收集依赖；监听目标变化时会在 blink 阶段自动重绑。

### 实现方式

frame consumer loader 在初始化和依赖变化时运行，正反两个 manager 保存 producer、Frame 类型与 handler Tag 的绑定。`FrameService` 根据 producer 和 frame 构造函数找到 consumer，但不直接调用 handler，而是把任务登记到 Anime 的 `FrameResolver`；字段 producer 由 `FrameProducerResolver` 在 action 末尾创建携带 `{ prev, next }` 的 diff frame。

### 模块职责

- `Frame/DiffFrame`：定义普通 frame 和字段变化 frame。
- `FrameConsumerRegistry`：保存 consumer loader，并收集其动态依赖。
- `FrameConsumerManager`：保存 producer+Frame 类型→consumer Tag 的正向绑定。
- `FrameProducerManager`：保存 consumer Tag→producer+Frame 类型的反向绑定。
- `FrameConsumerResolver`：依赖变化后重新绑定 frame consumer。
- `FrameProducerRegistry`：记录字段 producer 对应的 DiffFrame 构造函数。
- `FrameProducerResolver`：在 action 末尾把字段变化转换成 frame。
- `FrameService`：维护运行时绑定，并把匹配 frame 加入派发队列。

## Anime

`anime` 是 frame 的分 step 派发边界。frame 会先登记到当前 step，最外层 anime 的 handler 完成后再按 step 顺序执行；同一步的异步 consumer 会并行运行，全部完成后才会进入下一步。

```ts
@useAnime()
public play() {
  this.emit(new CountFrame({ prev: 0, next: 1 }));
  frameResolver.proceed();
  this.emit(new CountFrame({ prev: 1, next: 2 }));
}
```

### 实现方式

`useAnime` 用 `FrameResolver.launch()` 包装方法，嵌套 anime 共用外层 `_pending`、step 和队列。`FrameService.emit()` 把每个 consumer Tag 与 frame 登记到当前 step；边界结束后，resolver 从低 step 到高 step 处理队列，并使用 `Promise.all` 等待当前 step 的所有 handler。

### 模块职责

- `useAnime`：为方法建立可嵌套的 frame 调度边界。
- `FrameResolver`：保存 step 队列，排序派发并等待异步 handler。
- `FrameResolver.proceed`：推进 step，使后续 frame 进入下一批次。
- `FrameService`：把匹配的 consumer Tag 和 frame 登记到当前 step。
- `Model.emit`：把 Frame 交给 `FrameService` 和 anime 调度链。

## View

视图类同样使用 `@useModel()` 接入 blink 初始化流程，构造函数可以带必填参数。

```ts
@useModel()
class CounterView extends Model {
  @useRef()
  public counter?: CounterModel;
}
```

它不会注册 model code，但会把构造函数交给 blink/modelResolver 初始化。

### 实现方式

`@useModel()` 将构造和实例登记包在同一个 blink 内，因此 view 可以使用 memo、effect、ref 和各种 consumer。只有添加 `@useStore(code)` 时，才向 `StoreRegistry` 登记持久化 code。

### 模块职责

- `useModel`：让视图类接入 Model 初始化生命周期。
- `BlinkManager`：合并 view 构造期间产生的依赖和绑定刷新。
- `ModelResolver`：在 blink 中初始化 view 的 memo、effect 和 consumers。

## Complete Example

```ts
import {
  Model,
  Event,
  DiffEvent,
  DiffFrame,
  useModel,
  useDep,
  useMemo,
  useEffect,
  useChild,
  useEventConsumer,
  useEventProducer,
  useFrameProducer,
  useFrameConsumer,
} from 'set-piece';

class TodoDoneEvent extends Event<{ id: string }> {}
class TodoStatusEvent extends DiffEvent<string> {}
class TodoDoneFrame extends DiffFrame<boolean> {}

@useModel()
class TodoModel extends Model {
  constructor(public readonly id: string, title: string) {
    super();
    this.title = title;
  }

  @useDep()
  public title = '';

  @useEventProducer(() => TodoStatusEvent)
  @useDep()
  public status = 'open';

  @useFrameProducer(() => TodoDoneFrame)
  @useDep()
  public done = false;

  @useMemo()
  public get label() {
    return `${this.done ? '[x]' : '[ ]'} ${this.title}`;
  }

  public complete() {
    this.done = true;
    this.emit(new TodoDoneEvent({ id: this.id }));
  }
}

@useModel()
class TodoListModel extends Model {
  @useChild()
  public todos: TodoModel[] = [];

  public doneIds: string[] = [];

  @useMemo()
  public get remaining() {
    return this.todos.filter(todo => !todo.done).length;
  }

  @useEventConsumer((self: TodoListModel) => [self.todos, TodoDoneEvent])
  private handleDone(event: TodoDoneEvent) {
    this.doneIds.push(event.detail.id);
  }

  @useFrameConsumer((self: TodoListModel) => [self.todos, TodoDoneFrame])
  private async handleTodoFrame(frame: TodoDoneFrame) {
    console.log('todo done changed:', frame.detail.prev, frame.detail.next);
  }

  @useEffect()
  private reportRemaining() {
    console.log('remaining:', this.remaining);
  }
}

const list = new TodoListModel();
const todo = new TodoModel('1', 'Write docs');

list.todos.push(todo);
todo.complete();
```
