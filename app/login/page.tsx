import LoginForm from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const { as } = await searchParams;
  return <LoginForm role={as === "teacher" ? "teacher" : "admin"} />;
}
