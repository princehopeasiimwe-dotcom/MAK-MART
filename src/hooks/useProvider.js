import { useCallback, useEffect, useState } from "react";
import ProviderService from "../services/services";

function useProvider(providerId = null) {
  const [provider, setProvider] = useState(null);
  const [providers, setProviders] = useState([]);
  const [providerLoading, setProviderLoading] = useState(false);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [loadedProviderId, setLoadedProviderId] = useState(null);
  const [error, setError] = useState(null);

  const fetchProvider = useCallback(async (id = providerId) => {
    if (!id) return null;

    try {
      setProviderLoading(true);
      setError(null);
      const data =
        await ProviderService.getProviderById(id);

      setProvider(data);
      setError(null);

      return data;
    } catch (err) {
      setError(
        err.message || "Failed to load provider."
      );

      return null;
    } finally {
      setLoadedProviderId(id);
      setProviderLoading(false);
    }
  }, [providerId]);

  const fetchProviders = useCallback(async () => {
    try {
      setProvidersLoading(true);
      setError(null);

      const data =
        await ProviderService.getProviders();

      setProviders(data || []);

      return data;
    } catch (err) {
      setError(
        err.message || "Failed to load providers."
      );

      return [];
    } finally {
      setProvidersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (providerId) {
      void Promise.resolve().then(() => fetchProvider(providerId));
    }
  }, [providerId, fetchProvider]);

  return {
    provider,
    providers,
    loading:
      providerLoading ||
      providersLoading ||
      Boolean(providerId && loadedProviderId !== providerId),
    error,
    fetchProvider,
    fetchProviders,
  };
}

export default useProvider;