import type { Catalogue } from "@/catalogue/types";
import { useQuery } from "@tanstack/react-query";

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
