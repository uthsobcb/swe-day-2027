import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/app-kit";
import { RegistrationDetail } from "./view";

export default function Page() {
  return (
    <Suspense fallback={<LoadingBlock rows={6} />}>
      <RegistrationDetail />
    </Suspense>
  );
}
