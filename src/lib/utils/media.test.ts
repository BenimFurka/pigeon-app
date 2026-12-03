import { describe, it, expect } from 'vitest';
import { calculateMediaLayout, createAlbumLayout } from './media';

// Helper to create mock media items
function createPhotoMedia(width: number, height: number) {
	return {
		type: 'Photo' as const,
		file_id: 'test-id',
		width,
		height,
		file_url: 'test.jpg',
		file_size: 1000,
		spoiler: false
	};
}

function createVideoMedia(width: number, height: number) {
	return {
		type: 'Video' as const,
		file_id: 'test-id',
		width,
		height,
		file_url: 'test.mp4',
		file_size: 5000,
		duration: 30,
		supports_streaming: true
	};
}

function createGifMedia(width: number, height: number) {
	return {
		type: 'Gif' as const,
		file_id: 'test-id',
		width,
		height,
		file_url: 'test.gif',
		file_size: 2000,
		duration: 5
	};
}

function createStickerMedia(width: number, height: number) {
	return {
		type: 'Sticker' as const,
		file_id: 'test-id',
		width,
		height,
		file_url: 'test.webp',
		emoji: '😀'
	};
}

describe('calculateMediaLayout', () => {
	describe('empty or null cases', () => {
		it('should return empty layout for empty media array', () => {
			const result = calculateMediaLayout([], 400);
			expect(result).toEqual({ width: 0, height: 0, layout: [] });
		});

		it('should return empty layout for null maxWidth', () => {
			const result = calculateMediaLayout([createPhotoMedia(800, 600)], null);
			expect(result).toEqual({ width: 0, height: 0, layout: [] });
		});
	});

	describe('single image layouts', () => {
		it('should calculate layout for single square image', () => {
			const media = [createPhotoMedia(500, 500)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			expect(result.layout[0].item).toBe(0);
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);
			// Width should be min of image width and maxWidth (400)
			expect(result.width).toBe(400);
			expect(result.height).toBeCloseTo(400);
		});

		it('should calculate layout for single wide image (landscape)', () => {
			const media = [createPhotoMedia(1920, 1080)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			// Width should be limited to maxWidth (400)
			expect(result.width).toBe(400);
			expect(result.height).toBeCloseTo(225);
		});

		it('should calculate layout for single tall image (portrait)', () => {
			const media = [createPhotoMedia(1080, 1920)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			// Width should be limited to maxWidth (400)
			expect(result.width).toBe(400);
			expect(result.height).toBeCloseTo(711.11);
		});

		it('should calculate layout for single small image', () => {
			const media = [createPhotoMedia(200, 150)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			// Width should be image width (200) since it's smaller than maxWidth
			expect(result.width).toBe(200);
			expect(result.height).toBeCloseTo(150);
		});

		it('should handle video media', () => {
			const media = [createVideoMedia(1280, 720)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			expect(result.width).toBe(400);
			expect(result.height).toBeCloseTo(225);
		});

		it('should handle gif media', () => {
			const media = [createGifMedia(400, 300)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			expect(result.width).toBe(400);
			expect(result.height).toBeCloseTo(300);
		});

		it('should handle sticker media', () => {
			const media = [createStickerMedia(256, 256)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			expect(result.width).toBe(256);
			expect(result.height).toBeCloseTo(256);
		});
	});

	describe('two image layouts', () => {
		it('should layout two wide images vertically when both have aspect ratio > 1.4', () => {
			const media = [
				createPhotoMedia(1920, 600), // aspect ratio 3.2
				createPhotoMedia(1920, 800)  // aspect ratio 2.4
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(2);
			expect(result.width).toBe(400);
			// Both should be stacked vertically
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);
			expect(result.layout[1].x).toBe(0);
			expect(result.layout[1].y).toBeGreaterThan(0);
		});

		it('should stack mixed landscape/portrait images vertically', () => {
			const media = [
				createPhotoMedia(800, 600), // aspect ratio 1.33 (landscape)
				createPhotoMedia(600, 800)  // aspect ratio 0.75 (portrait)
			];
			const result = calculateMediaLayout(media, 400);

			expect(result.layout).toHaveLength(2);
			expect(result.width).toBe(400);
			// Vertical stacking only happens when the FIRST item is portrait
			// (or square next to portrait); landscape+portrait stacks too,
			// each image spanning the full width.
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);
			expect(result.layout[0].width).toBe(400);
			expect(result.layout[1].x).toBe(0);
			expect(result.layout[1].y).toBeGreaterThan(0);
			expect(result.layout[1].width).toBe(400);
		});

		it('should include percentage values for multi-image layouts', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 800)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect('xPercent' in result.layout[0]).toBe(true);
			expect('widthPercent' in result.layout[0]).toBe(true);
			expect('xPercent' in result.layout[1]).toBe(true);
			expect('widthPercent' in result.layout[1]).toBe(true);
		});
	});

	describe('three image layouts', () => {
		it('should layout three images with one on top and two on bottom', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(3);
			expect(result.width).toBe(400);
			
			// First image should span full width at top
			expect(result.layout[0].width).toBe(400);
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);
			
			// Second and third should be side by side at bottom
			expect(result.layout[1].x).toBe(0);
			expect(result.layout[1].y).toBeGreaterThan(0);
			expect(result.layout[2].x).toBeGreaterThan(0);
			expect(result.layout[2].y).toBe(result.layout[1].y);
		});
	});

	describe('four image layouts', () => {
		it('should layout four images with one on top and three on bottom', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(4);
			expect(result.width).toBe(400);
			
			// First image should span full width at top
			expect(result.layout[0].width).toBe(400);
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);
			
			// Second, third, fourth should be side by side at bottom
			expect(result.layout[1].x).toBe(0);
			expect(result.layout[1].y).toBeGreaterThan(0);
			expect(result.layout[2].x).toBeGreaterThan(result.layout[1].x);
			expect(result.layout[2].y).toBe(result.layout[1].y);
			expect(result.layout[3].x).toBeGreaterThan(result.layout[2].x);
			expect(result.layout[3].y).toBe(result.layout[1].y);
		});
	});

	describe('grid layouts (5+ images)', () => {
		it('should layout five images as one wide on top and a 2x2 grid below', () => {
			const media = [
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600)
			];
			const result = calculateMediaLayout(media, 400);

			expect(result.layout).toHaveLength(5);
			expect(result.width).toBe(400);

			// First image spans the full width at the top.
			expect(result.layout[0].width).toBe(400);
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].y).toBe(0);

			// The remaining four form a 2x2 grid below it: two columns
			// (x = 0 and x > 0) and two rows.
			const bottom = result.layout.slice(1);
			const colXs = [...new Set(bottom.map((item) => item.x))].sort((a, b) => a - b);
			const rowYs = [...new Set(bottom.map((item) => item.y))].sort((a, b) => a - b);
			expect(colXs).toHaveLength(2);
			expect(rowYs).toHaveLength(2);
			expect(colXs[0]).toBe(0);
			expect(colXs[1]).toBeGreaterThan(0);
			bottom.forEach((item) => {
				expect(item.y).toBeGreaterThan(0);
			});
		});

		it('should layout six images in a 3x2 grid', () => {
			const media = [
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600),
				createPhotoMedia(600, 600)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(6);
			
			// Check that we have 2 rows
			const uniqueY = [...new Set(result.layout.map(item => item.y))];
			expect(uniqueY.length).toBe(2);
		});

		it('should layout ten images in a grid', () => {
			const media = Array.from({ length: 10 }, () => createPhotoMedia(600, 600));
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(10);
			expect(result.width).toBe(400);
		});
	});

	describe('different container widths', () => {
		it('should handle narrow container (200px)', () => {
			const media = [createPhotoMedia(800, 600)];
			const result = calculateMediaLayout(media, 200);
			
			expect(result.width).toBe(200);
			expect(result.height).toBeCloseTo(150);
		});

		it('should handle medium container (600px)', () => {
			const media = [createPhotoMedia(800, 600)];
			const result = calculateMediaLayout(media, 600);
			
			expect(result.width).toBe(600);
			expect(result.height).toBeCloseTo(450);
		});

		it('should handle wide container (1000px)', () => {
			const media = [createPhotoMedia(800, 600)];
			const result = calculateMediaLayout(media, 1000);
			
			// Should be limited to image width (800) since it's smaller than maxWidth
			expect(result.width).toBe(800);
			expect(result.height).toBeCloseTo(600);
		});

		it('should handle two images in narrow container', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 800)
			];
			const result = calculateMediaLayout(media, 250);
			
			expect(result.width).toBe(250);
			expect(result.layout).toHaveLength(2);
		});
	});

	describe('mixed media types', () => {
		it('should handle mix of photos and videos', () => {
			const media = [
				createPhotoMedia(800, 600),
				createVideoMedia(640, 480)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(2);
		});

		it('should handle mix of photos and gifs', () => {
			const media = [
				createPhotoMedia(800, 600),
				createGifMedia(400, 400)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(2);
		});
	});

	describe('edge cases', () => {
		it('should handle media with missing dimensions (defaults to 200x200)', () => {
			const media = [
				{ type: 'Photo' as const, file_id: 'test-id', file_url: 'test.jpg', file_size: 1000, width: 0, height: 0, spoiler: false }
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(1);
			expect(result.width).toBe(200);
			expect(result.height).toBeCloseTo(200);
		});

		it('should handle very tall images in two-item layout', () => {
			const media = [
				createPhotoMedia(500, 2000),
				createPhotoMedia(500, 2000)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(2);
			// Should be side by side, not stacked
			expect(result.layout[0].y).toBe(result.layout[1].y);
		});

		it('should handle very wide images in two-item layout', () => {
			const media = [
				createPhotoMedia(2000, 500),
				createPhotoMedia(2000, 500)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.layout).toHaveLength(2);
			// Should be stacked vertically due to high aspect ratio
			expect(result.layout[1].y).toBeGreaterThan(result.layout[0].y);
		});
	});

	describe('container bounds enforcement', () => {
		it('should ensure single image width does not exceed container width', () => {
			const media = [createPhotoMedia(2000, 1500)];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.width).toBeLessThanOrEqual(400); // maxWidth
			expect(result.layout[0].width).toBeLessThanOrEqual(400);
		});

		it('should keep two stacked square images within the container', () => {
			const media = [
				createPhotoMedia(1000, 1000),
				createPhotoMedia(1000, 1000)
			];
			const result = calculateMediaLayout(media, 300);

			expect(result.width).toBe(300);
			// Square images stack vertically: each spans the container width
			// and sits below the previous one.
			expect(result.layout).toHaveLength(2);
			expect(result.layout[0].x).toBe(0);
			expect(result.layout[0].width).toBeLessThanOrEqual(300);
			expect(result.layout[1].x).toBe(0);
			expect(result.layout[1].y).toBeGreaterThan(result.layout[0].y);
			expect(result.layout[1].width).toBeLessThanOrEqual(300);
		});

		it('should ensure two images total height does not exceed maxHeight when stacked', () => {
			const media = [
				createPhotoMedia(2000, 1000),
				createPhotoMedia(2000, 1000)
			];
			const result = calculateMediaLayout(media, 400);
			
			// When stacked vertically, total height should not exceed maxHeight
			expect(result.height).toBeLessThanOrEqual(1200); // maxHeight = maxWidth * 1.5
		});

		it('should ensure three images total height does not exceed maxHeight', () => {
			const media = [
				createPhotoMedia(1000, 2000),
				createPhotoMedia(1000, 2000),
				createPhotoMedia(1000, 2000)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.height).toBeLessThanOrEqual(1200);
		});

		it('should ensure four images total height does not exceed maxHeight', () => {
			const media = [
				createPhotoMedia(1000, 2000),
				createPhotoMedia(1000, 2000),
				createPhotoMedia(1000, 2000),
				createPhotoMedia(1000, 2000)
			];
			const result = calculateMediaLayout(media, 400);
			
			expect(result.height).toBeLessThanOrEqual(1200);
		});

		it('should ensure grid items do not exceed container dimensions', () => {
			const media = Array.from({ length: 6 }, () => createPhotoMedia(1000, 1000));
			const result = calculateMediaLayout(media, 300);
			
			expect(result.width).toBe(300);
			expect(result.height).toBeLessThanOrEqual(450); // maxHeight = maxWidth * 1.5
			
			// Each item should not exceed container
			result.layout.forEach(item => {
				expect(item.width).toBeLessThanOrEqual(300);
				expect(item.height).toBeLessThanOrEqual(450);
			});
		});

		it('should handle very small container with multiple images', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 800)
			];
			// maxHeight defaults to 800px regardless of container width;
			// pass an explicit bound to check height enforcement.
			const result = calculateMediaLayout(media, 150, 300);

			expect(result.width).toBe(150);
			expect(result.height).toBeLessThanOrEqual(300);

			// Items should fit within container
			result.layout.forEach(item => {
				expect(item.width).toBeLessThanOrEqual(150);
				expect(item.height).toBeLessThanOrEqual(300);
			});
		});

		it('should ensure item positions do not cause overflow', () => {
			const media = [
				createPhotoMedia(800, 600),
				createPhotoMedia(600, 800)
			];
			const result = calculateMediaLayout(media, 400);
			
			// Check that items don't extend beyond container bounds
			result.layout.forEach(item => {
				expect(item.x + item.width).toBeLessThanOrEqual(result.width + 2); // Allow small margin for spacing
				expect(item.y + item.height).toBeLessThanOrEqual(result.height + 2);
			});
		});
	});
});

describe('createAlbumLayout', () => {
	describe('basic layouts', () => {
		it('should return empty layout for no items', () => {
			const result = createAlbumLayout({
				items: [],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result).toEqual({ width: 0, height: 0, layout: [] });
		});

		it('should handle single item', () => {
			const result = createAlbumLayout({
				items: [{ w: 800, h: 600 }],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result.layout).toHaveLength(1);
			expect(result.layout[0].item).toBe(0);
		});

		it('should handle two items', () => {
			const result = createAlbumLayout({
				items: [{ w: 800, h: 600 }, { w: 600, h: 800 }],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result.layout).toHaveLength(2);
		});

		it('should handle three items', () => {
			const result = createAlbumLayout({
				items: [{ w: 800, h: 600 }, { w: 600, h: 600 }, { w: 600, h: 600 }],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result.layout).toHaveLength(3);
		});

		it('should handle four items', () => {
			const result = createAlbumLayout({
				items: [
					{ w: 800, h: 600 },
					{ w: 600, h: 600 },
					{ w: 600, h: 600 },
					{ w: 600, h: 600 }
				],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result.layout).toHaveLength(4);
		});

		it('should handle five or more items (grid layout)', () => {
			const result = createAlbumLayout({
				items: Array.from({ length: 5 }, () => ({ w: 600, h: 600 })),
				maxWidth: 400,
				minWidth: 50,
				spacing: 2
			});
			
			expect(result.layout).toHaveLength(5);
		});
	});

	describe('custom spacing and constraints', () => {
		it('should respect custom spacing', () => {
			const result = createAlbumLayout({
				items: [{ w: 800, h: 600 }, { w: 600, h: 800 }],
				maxWidth: 400,
				minWidth: 50,
				spacing: 10
			});

			expect(result.layout).toHaveLength(2);
			// landscape+portrait stacks vertically: the gap between the two
			// items equals the configured spacing.
			const [first, second] = result.layout;
			expect(second.y).toBeGreaterThan(first.y);
			expect(second.y - (first.y + first.height)).toBeCloseTo(10, 5);
		});

		it('should respect custom maxHeight', () => {
			const result = createAlbumLayout({
				items: [{ w: 800, h: 600 }, { w: 600, h: 800 }],
				maxWidth: 400,
				minWidth: 50,
				spacing: 2,
				maxHeight: 200
			});
			
			expect(result.layout).toHaveLength(2);
			expect(result.height).toBeLessThanOrEqual(200);
		});
	});
});
