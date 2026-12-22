/** A file in a zip archive. */
export interface ZipEntry {
	name: string;
	bytes: Uint8Array;
}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;

/** Whether bytes are a zip archive, such as a .rosz file. */
export function isZip(bytes: Uint8Array): boolean {
	return (
		bytes.length >= 4 &&
		new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
			0,
			true,
		) === LOCAL_HEADER
	);
}

/**
 * Unpacks the files of a zip archive, such as the roster in a .rosz file. Only files that are stored or deflated can be
 * read, which is how zip archives store files almost always. Throws if the archive is broken.
 */
export async function unzip(bytes: Uint8Array): Promise<ZipEntry[]> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const end = findEndOfDirectory(view);
	const count = view.getUint16(end + 10, true);
	let offset = view.getUint32(end + 16, true);
	const entries: ZipEntry[] = [];

	for (let index = 0; index < count; index++) {
		if (view.getUint32(offset, true) !== DIRECTORY_ENTRY) {
			throw new Error("The zip archive is broken.");
		}
		const method = view.getUint16(offset + 10, true);
		const size = view.getUint32(offset + 20, true);
		const nameLength = view.getUint16(offset + 28, true);
		const extraLength = view.getUint16(offset + 30, true);
		const commentLength = view.getUint16(offset + 32, true);
		const local = view.getUint32(offset + 42, true);
		const name = new TextDecoder().decode(
			bytes.subarray(offset + 46, offset + 46 + nameLength),
		);
		offset += 46 + nameLength + extraLength + commentLength;

		if (view.getUint32(local, true) !== LOCAL_HEADER) {
			throw new Error("The zip archive is broken.");
		}
		const start =
			local +
			30 +
			view.getUint16(local + 26, true) +
			view.getUint16(local + 28, true);
		const data = bytes.subarray(start, start + size);
		if (method === 0) entries.push({ name, bytes: data });
		else if (method === 8) entries.push({ name, bytes: await inflate(data) });
	}
	return entries;
}

/** The end of the zip archive's directory, which can be followed by a comment. */
function findEndOfDirectory(view: DataView): number {
	const last = view.byteLength - 22;
	for (let offset = last; offset >= Math.max(0, last - 0xffff); offset--) {
		if (view.getUint32(offset, true) === END_OF_DIRECTORY) return offset;
	}
	throw new Error("The file isn't a zip archive.");
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
	const stream = new Blob([data as Uint8Array<ArrayBuffer>])
		.stream()
		.pipeThrough(new DecompressionStream("deflate-raw"));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}
