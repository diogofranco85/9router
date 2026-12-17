import ErrorPageView from "@/shared/components/ErrorPageView";

export default function NotFound() {
  return (
    <ErrorPageView
      code="404"
      title="Page not found"
      description="This route does not exist or was moved. Check the URL or head back to the dashboard."
      secondaryHref="/dashboard"
      secondaryLabel="Go to dashboard"
    />
  );
}
