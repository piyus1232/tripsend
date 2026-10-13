import { CreateTripForm } from "@/components/trips/create-trip-form";

export const instant = false;

export default function NewTripPage() {
  return (
    <div className="flex flex-1 items-start justify-center pt-8 sm:pt-16">
      <CreateTripForm />
    </div>
  );
}
