/** Value of the input/select/textarea that fired the event. */
export function inputValue(event: Event): string {
  const el = event.target;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement ? el.value : '';
}

/** Checked state of the checkbox that fired the event. */
export function isChecked(event: Event): boolean {
  return event.target instanceof HTMLInputElement && event.target.checked;
}

/** Number from a range/number input. */
export function inputNumber(event: Event): number {
  return Number(inputValue(event));
}
