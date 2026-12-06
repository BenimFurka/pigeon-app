import { shortHash, type HourCyclePreference } from './schema';

function validPrefix(code: string): string | null {
	const parts = code.split('-');
	for (let length = parts.length; length > 0; length--) {
		const candidate = parts.slice(0, length).join('-');
		try {
			const canonical = Intl.getCanonicalLocales(candidate)[0];
			if (canonical) return canonical;
		} catch {
		}
	}
	return null;
}

export function baseLocale(locale: string | null | undefined): string {
	if (!locale) return 'en';
	const base = locale.split('-x-')[0].trim();
	if (!base) return 'en';
	return validPrefix(base) ?? 'en';
}

export function intlLocaleId(code: string): string {
	const trimmed = code.trim();
	if (!trimmed) return 'und';
	const prefix = validPrefix(trimmed);
	if (prefix && prefix.toLowerCase() === trimmed.toLowerCase()) return prefix;
	return `${prefix ?? 'und'}-x-${shortHash(trimmed.toLowerCase())}`;
}

export function resolveHourCycle(
	preference: HourCyclePreference,
	packDefault: HourCyclePreference = 'auto'
): HourCyclePreference {
	if (preference !== 'auto') return preference;
	return packDefault;
}

export function hourCycleOptions(cycle: HourCyclePreference): { hourCycle?: 'h12' | 'h24' } {
	if (cycle === 'h12') return { hourCycle: 'h12' };
	if (cycle === 'h24') return { hourCycle: 'h24' };
	return {};
}
