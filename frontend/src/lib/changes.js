import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api";

// Everyone a complaint can be assigned to.
export function useTeam() {
  const { data } = useQuery({ queryKey: ["team"], queryFn: () => api.get("/team"), staleTime: 60 * 1000 });
  return data?.items || [];
}

export function useRefreshLists() {
  const client = useQueryClient();
  return () => [["complaints"], ["board"], ["overview"]].forEach((queryKey) => client.invalidateQueries({ queryKey }));
}

// Changes one or many complaints, then refreshes every list they appear in.
export function useComplaintChanges() {
  const client = useQueryClient();
  const refresh = useRefreshLists();

  const update = useMutation({
    mutationFn: ({ id, changes }) => api.patch(`/complaints/${id}`, changes),
    onSuccess: (data) => client.setQueryData(["complaint", data.complaint.id], data),
    onError: (error) => toast.error(error.message),
    onSettled: refresh,
  });
  const bulk = useMutation({
    mutationFn: ({ ids, changes }) => api.post("/complaints/bulk", { ids, changes }),
    onSuccess: ({ updated, failed }) => {
      if (failed.length) toast.error(`${failed.length} could not be changed. ${failed[0].message}`);
      if (updated) toast.success(`${updated} changed`);
    },
    onError: (error) => toast.error(error.message),
    onSettled: refresh,
  });
  return { update, bulk };
}
