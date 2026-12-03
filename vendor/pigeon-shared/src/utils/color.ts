export type Rgb = [number, number, number];

export type Oklch = {
	l: number;
	c: number;
	h: number;
};

export const ON_ACCENT_LIGHT = '#FFFFFF';
export const ON_ACCENT_DARK = '#111111';

export const MIN_TEXT_CONTRAST = 4.5;

/* OKLab <=> sRGB */

function encodeSrgb(channel: number): number {
	const c = Math.min(1, Math.max(0, channel));
	return Math.round((c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255);
}

function decodeSrgb(channel: number): number {
	const c = channel / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function oklchToLinearSrgb({ l, c, h }: Oklch): [number, number, number] {
	const radians = (h * Math.PI) / 180;
	const a = c * Math.cos(radians);
	const b = c * Math.sin(radians);

	const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = l - 0.0894841775 * a - 1.2914855480 * b;

	const l3 = l_ ** 3;
	const m3 = m_ ** 3;
	const s3 = s_ ** 3;

	return [
		4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
		-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
		-0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3
	];
}

export function oklchToRgb(color: Oklch): Rgb {
	return oklchToLinearSrgb(color).map((v) => encodeSrgb(v)) as Rgb;
}

export function rgbToOklch(rgb: Rgb): Oklch {
	const [r, g, b] = rgb.map(decodeSrgb);

	const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
	const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
	const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

	const l_ = Math.cbrt(l);
	const m_ = Math.cbrt(m);
	const s_ = Math.cbrt(s);

	const lightness = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
	const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
	const b2 = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

	const chroma = Math.sqrt(a * a + b2 * b2);
	// Оттенок undefined при нулевой насыщенности (серый): берём 0, чтобы не плодить NaN.
	const hue = chroma < 1e-7 ? 0 : (((Math.atan2(b2, a) * 180) / Math.PI) + 360) % 360;

	return { l: lightness, c: chroma, h: hue };
}

export function fitToGamut({ l, c, h }: Oklch): Oklch {
	const lightness = Math.min(1, Math.max(0, l));
	if (c <= 0) return { l: lightness, c: 0, h };

	const inGamut = (chroma: number) => {
		const lin = oklchToLinearSrgb({ l: lightness, c: chroma, h });
		const epsilon = 1e-4;
		return lin.every((v) => v >= -epsilon && v <= 1 + epsilon);
	};

	if (inGamut(c)) return { l: lightness, c, h };

	let low = 0;
	let high = c;
	for (let i = 0; i < 24 && high - low > 1e-4; i++) {
		const mid = (low + high) / 2;
		if (inGamut(mid)) low = mid;
		else high = mid;
	}
	return { l: lightness, c: low, h };
}

export function formatOklch({ l, c, h }: Oklch, precision = 4): string {
	const round = (v: number) => Number(v.toFixed(precision));
	return `oklch(${round(l)} ${round(c)} ${round(h)})`;
}

/* Constrast */

export function relativeLuminance([r, g, b]: Rgb): number {
	const [lr, lg, lb] = [r, g, b].map((channel) => {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

export function contrastRatio(a: Rgb, b: Rgb): number {
	const la = relativeLuminance(a);
	const lb = relativeLuminance(b);
	const lighter = Math.max(la, lb);
	const darker = Math.min(la, lb);
	return (lighter + 0.05) / (darker + 0.05);
}

export function contrastWithText(fill: Rgb): { light: number; dark: number } {
	const white: Rgb = [255, 255, 255];
	const black: Rgb = [17, 17, 17];
	return { light: contrastRatio(white, fill), dark: contrastRatio(black, fill) };
}

export function pickContrastText(fill: Rgb): string {
	const { light, dark } = contrastWithText(fill);
	return dark > light ? ON_ACCENT_DARK : ON_ACCENT_LIGHT;
}

export type AccentSolution = {
	lightness: number;
	chroma: number;
	text: string;
	contrast: number;
};

type Best = { contrast: number; text: string };

function bestTextOn(color: Oklch): Best {
	const fill = oklchToRgb(color);
	const { light, dark } = contrastWithText(fill);
	return light >= dark ? { contrast: light, text: ON_ACCENT_LIGHT } : { contrast: dark, text: ON_ACCENT_DARK };
}


function searchLightness(from: number, to: number, meets: (l: number) => boolean) {
	if (meets(to)) return to;
	if (meets(from)) return from;

	let lo = from;
	let hi = to;
	for (let i = 0; i < 24 && hi - lo > 0.001; i++) {
		const mid = (lo + hi) / 2;
		if (meets(mid)) hi = mid;
		else lo = mid;
	}
	return hi;
}


export function solveAccent(color: Oklch): AccentSolution {
	const lightness = Math.min(1, Math.max(0, color.l));
	const hue = ((color.h % 360) + 360) % 360;

	const at = (l: number) => {
		const fitted = fitToGamut({ l, c: color.c, h: hue });
		return { lightness: fitted.l, chroma: fitted.c, ...bestTextOn(fitted) };
	};

	const meets = (l: number) => at(l).contrast >= MIN_TEXT_CONTRAST;

	if (meets(lightness)) return at(lightness);

	const darker = searchLightness(lightness, 0, meets);
	const lighter = searchLightness(lightness, 1, meets);

	const candidates = [darker, lighter].filter((l): l is number => l != null);
	if (!candidates.length) return at(lightness);

	const chosen = candidates.reduce((best, l) =>
		Math.abs(l - lightness) < Math.abs(best - lightness) ? l : best
	);
	return at(chosen);
}

/* Migration from old model */
/* TODO: Remove after full migration */
export function hslToRgb(hue: number, saturation: number, lightness: number): Rgb {
	const h = ((hue % 360) + 360) % 360;
	const s = Math.min(100, Math.max(0, saturation)) / 100;
	const l = Math.min(100, Math.max(0, lightness)) / 100;

	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;

	let rgb: [number, number, number];
	if (h < 60) rgb = [c, x, 0];
	else if (h < 120) rgb = [x, c, 0];
	else if (h < 180) rgb = [0, c, x];
	else if (h < 240) rgb = [0, x, c];
	else if (h < 300) rgb = [x, 0, c];
	else rgb = [c, 0, x];

	return rgb.map((v) => Math.round((v + m) * 255)) as Rgb;
}

export function hslToOklch(hue: number, saturation: number, lightness: number): Oklch {
	return rgbToOklch(hslToRgb(hue, saturation, lightness));
}

export function parseCssNumber(value: string | null | undefined): number | null {
	if (value == null) return null;
	const match = value.match(/-?(?:\d+(?:\.\d+)?|\.\d+)/);
	if (!match) return null;
	const n = Number(match[0]);
	return Number.isFinite(n) ? n : null;
}

