export interface RectLike {
	top: number;
	bottom: number;
	height: number;
}

export function isMostlyVisible(rect: RectLike, bounds: RectLike): boolean {
	const overlap = Math.min(rect.bottom, bounds.bottom) - Math.max(rect.top, bounds.top);
	if (overlap <= 0) {
		return false;
	}

	const shorter = Math.min(rect.height, bounds.height);
	if (shorter <= 0) {
		return false;
	}

	return overlap >= shorter / 2;
}