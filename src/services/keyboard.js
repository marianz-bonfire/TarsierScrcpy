import { AndroidKeyCode, AndroidKeyEventAction, AndroidKeyEventMeta } from '@yume-chan/scrcpy';

const MODIFIERS = {
  ShiftLeft: AndroidKeyEventMeta.Shift | AndroidKeyEventMeta.ShiftLeft,
  ShiftRight: AndroidKeyEventMeta.Shift | AndroidKeyEventMeta.ShiftRight,
  ControlLeft: AndroidKeyEventMeta.Ctrl | AndroidKeyEventMeta.CtrlLeft,
  ControlRight: AndroidKeyEventMeta.Ctrl | AndroidKeyEventMeta.CtrlRight,
  AltLeft: AndroidKeyEventMeta.Alt | AndroidKeyEventMeta.AltLeft,
  AltRight: AndroidKeyEventMeta.Alt | AndroidKeyEventMeta.AltRight,
  MetaLeft: AndroidKeyEventMeta.Meta | AndroidKeyEventMeta.MetaLeft,
  MetaRight: AndroidKeyEventMeta.Meta | AndroidKeyEventMeta.MetaRight,
};

/** Translates browser key events (`KeyboardEvent.code`) to Android key events. */
export class KeyboardInjector {
  #controller;
  #pressed = new Set();
  #capsLock = false;
  #numLock = true;

  constructor(controller) {
    this.#controller = controller;
  }

  /** Follow the computer's lock keys, which may change while unfocused. */
  syncLocks(event) {
    this.#capsLock = event.getModifierState('CapsLock');
    this.#numLock = event.getModifierState('NumLock');
  }

  async down(code) {
    if (!AndroidKeyCode[code]) return;
    const repeat = this.#pressed.has(code) ? 1 : 0;
    this.#pressed.add(code);
    await this.#inject(AndroidKeyEventAction.Down, code, repeat);
  }

  async up(code) {
    if (!this.#pressed.delete(code)) return;
    await this.#inject(AndroidKeyEventAction.Up, code, 0);
  }

  async press(code) {
    await this.down(code);
    await this.up(code);
  }

  /** Release everything, e.g. when the screen loses focus mid-press. */
  async reset() {
    for (const code of [...this.#pressed]) await this.up(code);
  }

  get metaState() {
    let state = 0;
    for (const code of this.#pressed) state |= MODIFIERS[code] ?? 0;
    if (this.#capsLock) state |= AndroidKeyEventMeta.CapsLock;
    if (this.#numLock) state |= AndroidKeyEventMeta.NumLock;
    return state;
  }

  #inject(action, code, repeat) {
    return this.#controller.injectKeyCode({
      action,
      keyCode: AndroidKeyCode[code],
      repeat,
      metaState: this.metaState,
    });
  }
}
