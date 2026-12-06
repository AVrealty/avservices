import { LiveRequestList } from "./LiveRequestList";
import { LiveRequestDetail } from "./LiveRequestDetail";

export function LiveTechnicianJobs({ id }: { id?: string }) {
  if (id) return <LiveRequestDetail key={id} id={id} role="technician" />;
  return (
    <>
      <h1 className="sr-only">Assigned jobs</h1>
      <LiveRequestList role="technician" />
    </>
  );
}
