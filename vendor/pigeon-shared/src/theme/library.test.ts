import { describe, it, expect } from 'vitest';
import { parseLibrary, MAX_THEMES } from './library';

const entry = (over: Record<string, unknown> = {}) => ({
	id: 'a',
	name: 'Тема',
	savedAt: 1700000000000,
	theme: { version: 1, mode: 'dark', accent: { l: 0.5, c: 0.1, h: 250 } },
	...over
});

describe('parseLibrary', () => {
	it('читает корректную библиотеку', () => {
		const parsed = parseLibrary(JSON.stringify([entry()]));
		expect(parsed).toHaveLength(1);
		expect(parsed[0].name).toBe('Тема');
		expect(parsed[0].theme.accent).toEqual({ l: 0.5, c: 0.1, h: 250 });
	});

	it('пустое и отсутствующее значение дают пустую библиотеку', () => {
		expect(parseLibrary(null)).toEqual([]);
		expect(parseLibrary('')).toEqual([]);
		expect(parseLibrary('[]')).toEqual([]);
	});

	// Потеря одной темы лучше, чем пустая библиотека из-за одной строки.
	it('выбрасывает битые записи по одной, сохраняя остальные', () => {
		const parsed = parseLibrary(
			JSON.stringify([entry(), null, 'строка', { id: 'b' }, { theme: { version: 1 } }, entry()])
		);
		expect(parsed).toHaveLength(2);
	});

	it('битый JSON не роняет разбор', () => {
		expect(parseLibrary('{это не json')).toEqual([]);
		expect(parseLibrary('не массив')).toEqual([]);
		expect(parseLibrary('{"a":1}')).toEqual([]);
	});

	it('подставляет id и имя, если их нет', () => {
		const parsed = parseLibrary(
			JSON.stringify([
				{ theme: { version: 1, name: 'Без имени', accent: { h: 10 } } },
				{ theme: { version: 1, accent: { h: 10 } } }
			])
		);
		expect(parsed[0].id).toBe('Без имени-0');
		expect(parsed[0].name).toBe('Без имени');
		expect(parsed[1].id).toBe('theme-1');
	});

	it('обрезает слишком длинное имя', () => {
		const parsed = parseLibrary(JSON.stringify([entry({ name: 'я'.repeat(200) })]));
		expect(parsed[0].name.length).toBeLessThanOrEqual(64);
	});

	it('не доверяет id из хранилища вслепую — не-html он безопасен, но проверяется на тип', () => {
		const parsed = parseLibrary(JSON.stringify([entry({ id: { nested: true } })]));
		expect(typeof parsed[0].id).toBe('string');
	});

	it('ограничивает количество тем', () => {
		const many = Array.from({ length: MAX_THEMES + 20 }, (_, i) =>
			entry({ id: `id-${i}`, name: `Тема ${i}` })
		);
		expect(parseLibrary(JSON.stringify(many))).toHaveLength(MAX_THEMES);
	});

	it('запись без сохранённого времени читается как нулевая', () => {
		const parsed = parseLibrary(
			JSON.stringify([{ id: 'a', name: 'A', theme: { version: 1, accent: { h: 10 } } }])
		);
		expect(parsed[0].savedAt).toBe(0);
	});
});