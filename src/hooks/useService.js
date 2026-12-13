import { useCallback, useEffect, useState } from "react";
import ServiceService from "../services/services";
import { fetchCached, peek } from "../lib/queryCache";

function useService(serviceId = null) {
  const [service, setService] = useState(null);
  const [services, setServices] = useState([]);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [loadedServiceId, setLoadedServiceId] = useState(null);
  const [error, setError] = useState(null);

  const fetchService = useCallback(async (id = serviceId) => {
    if (!id) return null;

    try {
      setServiceLoading(true);
      setError(null);
      const data =
        await ServiceService.getServiceById(id);

      setService(data);
      setError(null);

      return data;
    } catch (err) {
      setError(
        err.message || "Failed to load service."
      );

      return null;
    } finally {
      setLoadedServiceId(id);
      setServiceLoading(false);
    }
  }, [serviceId]);

  const fetchServices = useCallback(async (filters = {}) => {
    const key = `services:${JSON.stringify(filters)}`;
    const cached = peek(key);

    try {
      setError(null);

      // show the last list straight away; only spin when there is nothing yet
      if (cached) setServices(cached);
      else setServicesLoading(true);

      const data = await fetchCached(key, () => ServiceService.getServices(filters), { force: true });

      setServices(data || []);

      return data;
    } catch (err) {
      setError(
        err.message || "Failed to load services."
      );

      return [];
    } finally {
      setServicesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (serviceId) {
      void Promise.resolve().then(() => fetchService(serviceId));
    }
  }, [serviceId, fetchService]);

  return {
    service,
    services,
    loading:
      serviceLoading ||
      servicesLoading ||
      Boolean(serviceId && loadedServiceId !== serviceId),
    error,
    fetchService,
    fetchServices,
  };
}

export default useService;