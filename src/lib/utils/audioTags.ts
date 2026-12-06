export interface AudioTags {
	title?: string;
	artist?: string;
	cover?: Blob;
}

const MAX_HEAD_BYTES = 16 * 1024 * 1024;

function cleanText(value: string): string | undefined {
	const cleaned = value.replace(/\0.*$/s, '').trim();
	return cleaned ? cleaned.slice(0, 256) : undefined;
}

function decodeText(bytes: Uint8Array, encoding: number): string {
	try {
		switch (encoding) {
			case 1:
				return new TextDecoder('utf-16').decode(bytes);
			case 2:
				return new TextDecoder('utf-16be').decode(bytes);
			case 3:
				return new TextDecoder('utf-8').decode(bytes);
			default:
				return new TextDecoder('iso-8859-1').decode(bytes);
		}
	} catch {
		return new TextDecoder('utf-8').decode(bytes);
	}
}

function readSyncsafe(bytes: Uint8Array, offset: number): number {
	return (
		((bytes[offset] & 0x7f) << 21) |
		((bytes[offset + 1] & 0x7f) << 14) |
		((bytes[offset + 2] & 0x7f) << 7) |
		(bytes[offset + 3] & 0x7f)
	);
}

function parseId3v2(bytes: Uint8Array): AudioTags {
	const tags: AudioTags = {};
	if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
		return tags;
	}
	const major = bytes[3];
	const flags = bytes[5];
	const tagSize = readSyncsafe(bytes, 6);
	let offset = 10;

	if (flags & 0x40) {
		if (major === 4 && offset + 4 <= bytes.length) {
			offset += 4 + readSyncsafe(bytes, offset);
		} else if (offset + 4 <= bytes.length) {
			offset += 4 + ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]);
		}
	}

	const end = Math.min(bytes.length, 10 + tagSize);
	while (offset + 10 <= end) {
		const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
		if (id.trim() === '') break; // padding
		const frameSize = major === 4
			? readSyncsafe(bytes, offset + 4)
			: ((bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7]);
		const bodyStart = offset + 10;
		const bodyEnd = Math.min(end, bodyStart + frameSize);
		if (frameSize <= 0 || bodyStart >= end) break;

		if (id === 'TIT2' || id === 'TPE1') {
			const text = cleanText(decodeText(bytes.subarray(bodyStart + 1, bodyEnd), bytes[bodyStart]));
			if (text) {
				if (id === 'TIT2') tags.title ??= text;
				else tags.artist ??= text;
			}
		} else if (id === 'APIC' && !tags.cover) {
			const cover = parseApic(bytes.subarray(bodyStart, bodyEnd));
			if (cover) tags.cover = cover;
		}
		offset = bodyStart + frameSize;
	}
	return tags;
}

function parseApic(frame: Uint8Array): Blob | undefined {
	if (frame.length < 4) return undefined;
	const encoding = frame[0];
	let pos = 1;

	let mimeEnd = pos;
	while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd++;
	const mime = new TextDecoder('iso-8859-1').decode(frame.subarray(pos, mimeEnd)).trim();
	pos = mimeEnd + 1;
	if (pos >= frame.length) return undefined;
	pos++; // picture type

	const wide = encoding === 1 || encoding === 2;
	while (pos < frame.length) {
		if (wide) {
			if (frame[pos] === 0 && frame[pos + 1] === 0) { pos += 2; break; }
			pos += 2;
		} else {
			if (frame[pos] === 0) { pos += 1; break; }
			pos += 1;
		}
	}
	if (pos >= frame.length) return undefined;

	const data = frame.subarray(pos);
	const type = mime && mime !== '-->' ? mime : sniffImageType(data);
	return type ? new Blob([data.slice()], { type }) : undefined;
}

function sniffImageType(data: Uint8Array): string | undefined {
	if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg';
	if (data[0] === 0x89 && data[1] === 0x50) return 'image/png';
	if (data[0] === 0x47 && data[1] === 0x49) return 'image/gif';
	if (data[0] === 0x42 && data[1] === 0x4d) return 'image/bmp';
	return undefined;
}

function parseFlac(bytes: Uint8Array): AudioTags {
	const tags: AudioTags = {};
	if (bytes.length < 8 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'fLaC') {
		return tags;
	}
	let offset = 4;
	while (offset + 4 <= bytes.length) {
		const header = bytes[offset];
		const isLast = (header & 0x80) !== 0;
		const type = header & 0x7f;
		const length = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
		const bodyStart = offset + 4;
		const bodyEnd = Math.min(bytes.length, bodyStart + length);

		if (type === 4) {
			parseVorbisComment(bytes.subarray(bodyStart, bodyEnd), tags);
		} else if (type === 6 && !tags.cover) {
			const cover = parseFlacPicture(bytes.subarray(bodyStart, bodyEnd));
			if (cover) tags.cover = cover;
		}
		offset = bodyStart + length;
		if (isLast) break;
	}
	return tags;
}

function parseVorbisComment(body: Uint8Array, tags: AudioTags): void {
	const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
	let pos = 0;
	if (pos + 4 > body.length) return;
	pos += 4 + view.getUint32(pos, true); // vendor string
	if (pos + 4 > body.length) return;
	const count = view.getUint32(pos, true);
	pos += 4;
	for (let i = 0; i < count && pos + 4 <= body.length; i++) {
		const len = view.getUint32(pos, true);
		pos += 4;
		if (pos + len > body.length) break;
		const entry = new TextDecoder('utf-8').decode(body.subarray(pos, pos + len));
		pos += len;
		const eq = entry.indexOf('=');
		if (eq <= 0) continue;
		const key = entry.slice(0, eq).trim().toUpperCase();
		const value = cleanText(entry.slice(eq + 1));
		if (!value) continue;
		if (key === 'TITLE') tags.title ??= value;
		else if (key === 'ARTIST' || key === 'ALBUMARTIST') tags.artist ??= value;
	}
}

function parseFlacPicture(body: Uint8Array): Blob | undefined {
	const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
	let pos = 0;
	const readU32 = () => {
		if (pos + 4 > body.length) throw new Error('truncated');
		const v = view.getUint32(pos, false);
		pos += 4;
		return v;
	};
	try {
		pos += 4; // picture type
		const mimeLen = readU32();
		const mime = new TextDecoder('iso-8859-1').decode(body.subarray(pos, pos + mimeLen)).trim();
		pos += mimeLen;
		const descLen = readU32();
		pos += descLen + 16; // description + width/height/depth/colors
		const dataLen = readU32();
		const data = body.subarray(pos, Math.min(body.length, pos + dataLen));
		if (!data.length) return undefined;
		const type = mime && mime !== '-->' ? mime : sniffImageType(data);
		return type ? new Blob([data.slice()], { type }) : undefined;
	} catch {
		return undefined;
	}
}

async function parseId3v1(file: File): Promise<Pick<AudioTags, 'title' | 'artist'>> {
	const out: Pick<AudioTags, 'title' | 'artist'> = {};
	if (file.size < 128) return out;
	try {
		const tail = new Uint8Array(await file.slice(file.size - 128).arrayBuffer());
		if (String.fromCharCode(tail[0], tail[1], tail[2]) !== 'TAG') return out;
		const decode = (from: number) =>
			cleanText(new TextDecoder('iso-8859-1').decode(tail.subarray(from, from + 30)));
		out.title = decode(3);
		out.artist = decode(33);
	} catch {
		// ignore
	}
	return out;
}

export async function extractLocalAudioTags(file: File): Promise<AudioTags> {
	try {
		const headBytes = Math.min(file.size, MAX_HEAD_BYTES);
		const bytes = new Uint8Array(await file.slice(0, headBytes).arrayBuffer());
		const tags = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'fLaC'
			? parseFlac(bytes)
			: parseId3v2(bytes);
		if (!tags.title || !tags.artist) {
			const v1 = await parseId3v1(file);
			tags.title ??= v1.title;
			tags.artist ??= v1.artist;
		}
		return tags;
	} catch {
		return {};
	}
}
