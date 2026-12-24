/**
 * The few texts the shared components show. They are English until the app passes its own `t()`
 * with `setTranslator`, and each app's Swedish dictionary needs them (its i18n test reads this
 * package too).
 */
type Translate = (text: string) => string;

let translate: Translate = (text) => text;

export function setTranslator(t: Translate) {
  translate = t;
}

export function t(text: string): string {
  return translate(text);
}
