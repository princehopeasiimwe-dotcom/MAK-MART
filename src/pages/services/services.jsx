import { useEffect, useState } from "react";
import ServiceCard from "../../components/services/ServiceCard";
import useService from "../../hooks/useService";
import useRatings from "../../hooks/useRatings";
import { rankServices } from "../../lib/ranking";

import usePageSeo from "../../hooks/usePageSeo";

function Services() {
  usePageSeo({ title: "Campus services", description: "Find student-run services around Makerere University: tutoring, printing, hair, repairs and more." });

	const { services, loading, error, fetchServices } = useService();

	const { providerStats, serviceStats } = useRatings();

	const [loaded, setLoaded] = useState(false);

	useEffect(() => {
		fetchServices().finally(() => setLoaded(true));
	}, [fetchServices]);

	return (
		<main className="page-container">
			<div className="page-header">
				<span className="eyebrow">MAK MART SERVICES</span>
				<h1>Services around campus</h1>
				<p>Find trusted student providers for your next task.</p>
			</div>

			{loading && <p>Loading services...</p>}
			{error && <p role="alert">{error}</p>}
			{loaded && !loading && !error && services.length === 0 && (
				<div className="empty-state">
					<h2>No services available yet.</h2>
					<p>Check back soon.</p>
				</div>
			)}
			{!loading && !error && services.length > 0 && (
				<div className="services-grid">
					{rankServices(services, providerStats, serviceStats).map((service) => (
						<ServiceCard key={service.id} service={service} />
					))}
				</div>
			)}
		</main>
	);
}

export default Services;