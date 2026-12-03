import { parseThemeFile, type ThemeFile } from '../theme/schema';

const modules = import.meta.glob<{ default: unknown }>('./*.json');

export const BUNDLED_THEME_IDS = Object.keys(modules)
	.map((path) => path.replace(/^\.\//, '').replace(/\.json$/, ''))
	.sort();

export type BundledTheme = {
	id: string;
	theme: ThemeFile;
};

export async function loadBundledTheme(id: string): Promise<BundledTheme | null> {
	const loader = modules[`./${id}.json`];
	if (!loader) return null;

	const module = await loader();
	const raw = typeof module.default === 'string' ? module.default : JSON.stringify(module.default);
	const parsed = parseThemeFile(raw);
	if (!parsed.ok) {
		console.warn(`[themes] ${id}: ${parsed.error.message}`);
		return null;
	}
	return { id, theme: { ...parsed.theme, name: parsed.theme.name ?? id } };
}

export async function loadBundledThemes(): Promise<BundledTheme[]> {
	const loaded = await Promise.all(BUNDLED_THEME_IDS.map((id) => loadBundledTheme(id)));
	return loaded.filter((theme): theme is BundledTheme => theme !== null);
}
