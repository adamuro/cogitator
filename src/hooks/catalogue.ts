import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type {
	Catalogue,
	Detachment,
	DetailsCatalogue,
	Stratagem,
	Unit,
} from "@/catalogue/types";

/** Where the units created by `npm run update-units` come from, which are only loaded once. */
export const catalogue = queryOptions({
	queryKey: ["catalogue"],
	queryFn: async (): Promise<Catalogue> => {
		const response = await fetch("/units.json");
		if (!response.ok) throw new Error("The unit data is missing.");

		return response.json();
	},
	staleTime: Number.POSITIVE_INFINITY,
	retry: 1,
});

export function useCatalogue() {
	return useQuery(catalogue);
}

const details = queryOptions({
	queryKey: ["details"],
	queryFn: async (): Promise<DetailsCatalogue> => {
		const response = await fetch("/details.json");
		if (!response.ok) throw new Error("The details of the units are missing.");

		return response.json();
	},
	staleTime: Number.POSITIVE_INFINITY,
	retry: 1,
});

/**
 * Loads the names of every ability of the units, which only their full profiles show, once one of them opens, or a list
 * that names their wargear.
 */
export function useDetails(isEnabled = true) {
	return useQuery({ ...details, enabled: isEnabled });
}

/** Starts loading what the full profiles show before one opens, such as while the pointer is over its button. */
export function usePrefetchDetails(): () => void {
	const client = useQueryClient();
	return () => {
		void client.prefetchQuery(details);
	};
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

/** The detachments of the catalogue by their ids. Empty until the catalogue has loaded. */
export function useDetachmentsById(): ReadonlyMap<string, Detachment> {
	const { data } = useCatalogue();
	return useMemo(
		() =>
			new Map(
				data?.detachments.map((detachment) => [detachment.id, detachment]),
			),
		[data],
	);
}
