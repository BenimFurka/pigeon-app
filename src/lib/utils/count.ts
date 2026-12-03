const UNITS: { limit: number; suffix: string }[] = [
	{ limit: 1000, suffix: 'K' },
	{ limit: 1_000_000, suffix: 'M' },
	{ limit: 1_000_000_000, suffix: 'B' }
];

export function formatCount(value: number): string {
	if (!Number.isFinite(value) || value < 0) {
		return '0';
	}

	const count = Math.floor(value);

	if (count < 1000) {
		return String(count);
	}

	let index = 0;
	for (let i = 0; i < UNITS.length; i++) {
		if (count < UNITS[i].limit) break;
		index = i;
	}

	const scaled = count / UNITS[index].limit;
	let rounded = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;

	if (rounded >= 1000 && index + 1 < UNITS.length) {
		index += 1;
		rounded = Math.round((count / UNITS[index].limit) * 10) / 10;
	}

	return `${rounded}${UNITS[index].suffix}`;
}