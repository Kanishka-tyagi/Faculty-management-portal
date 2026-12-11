import Layout from "../components/Layout";

export default function StudentDashboard() {
  return (
    <Layout title="Student Dashboard">
      <div className="rounded-xl bg-white p-6 shadow">
        <p className="mb-2 font-medium">Coming in the next sprints:</p>
        <ul className="list-disc pl-5 text-slate-600">
          <li>Submit an academic query</li>
          <li>Track query status and responses</li>
          <li>Notifications</li>
        </ul>
      </div>
    </Layout>
  );
}
