/**
 * Whether the player mostly taps, such as on a phone. A text field shouldn't get the focus on its own there, since the
 * keyboard would open and hide what's under the field.
 */
export function isTouchScreen(): boolean {
	return matchMedia("(pointer: coarse)").matches;
}
