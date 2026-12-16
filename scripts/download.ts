export async function download(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Could not download ${url}: ${response.status}`);
	}
	return response.text();
}
