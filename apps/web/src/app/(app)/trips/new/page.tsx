import { CreateTripForm } from "@/components/trips/create-trip-form";

export const instant = false;

export default function NewTripPage() {
  return (
    <div className="flex w-full flex-1 items-center justify-center px-4 py-10 sm:px-6">
      <CreateTripForm />
    </div>
  );
}
