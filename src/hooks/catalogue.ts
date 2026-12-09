import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Catalogue, Detachment, Stratagem, Unit } from "@/catalogue/types";

/** Loads the units created by `npm run update-units`. */
export function useCatalogue() {
	return useQuery({
		queryKey: ["catalogue"],
		queryFn: async (): Promise<Catalogue> => {
			const response = await fetch("/units.json");
			if (!response.ok) throw new Error("The unit data is missing.");

			return response.json();
		},
		staleTime: Number.POSITIVE_INFINITY,
		retry: 1,
	});
}

/** The units of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useDatasheets(): ReadonlyMap<string, Unit> {
	const { data } = useCatalogue();
	return useMemo(
		() => new Map(data?.units.map((unit) => [unit.id, unit])),
		[data],
	);
}

/** The stratagems of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useStratagems(): ReadonlyMap<string, Stratagem> {
	const { data } = useCatalogue();
	return useMemo(
		() =>
			new Map(data?.stratagems.map((stratagem) => [stratagem.id, stratagem])),
		[data],
	);
}

const NO_DETACHMENTS: Detachment[] = [];

/** Every detachment, by name. Empty until the catalogue has loaded. */
export function useDetachments(): Detachment[] {
	return useCatalogue().data?.detachments ?? NO_DETACHMENTS;
}
