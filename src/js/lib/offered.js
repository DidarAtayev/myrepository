/**
 * A setting that the page changed because the visitor took an offer belongs to the text the offer
 * was made for. This keeps what the control held before, and gives it back as soon as another text
 * is read: the header that was skipped for one dump is not applied to the next message. A value the
 * visitor sets after that is theirs, and stays.
 *
 * `control` is anything with a `value`, such as an input box.
 */
export function offeredSetting(control) {
  // { text, before }: the text the offer was made for, and what the control held until then.
  let held = null;
  return {
    /** The visitor took an offer for `text` that needs the control at `value`. */
    set(text, value) {
      const before = control.value;
      control.value = String(value);
      held = { text, before: held?.before ?? before };
    },
    /** Called before `text` is read: for another text than the offer's, the earlier value is back. */
    readFor(text) {
      if (held && held.text !== text) this.undo();
    },
    /** The offer is taken back. */
    undo() {
      if (!held) return;
      control.value = held.before;
      held = null;
    },
    /** The visitor set the control, or a sample brought its own value: nothing is given back. */
    release() {
      held = null;
    },
    /** For two texts that change places together with their settings. */
    get held() {
      return held;
    },
    set held(next) {
      held = next;
    },
  };
}
