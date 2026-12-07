import Image from "next/image";
import logo from "./logo.png";

/** The name of the app in rusty iron, over a red blade. */
export function Logo() {
	return (
		<Image
			src={logo}
			alt="Cogitator"
			sizes="7rem"
			priority
			className="h-9 w-auto"
		/>
	);
}
