import { Suspense } from "react";
import { LoadingBlock } from "@/components/ui/app-kit";
import { View } from "./view";

export default function Page() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <View />
    </Suspense>
  );
}
