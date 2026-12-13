import { useCallback, useState } from "react";
import EventService from "../services/eventService";
import useCachedQuery from "./useCachedQuery";
import { invalidate } from "../lib/queryCache";

const EMPTY = [];

function useEvents(options = {}) {
  const { createdBy = null, upcomingOnly = false, autoLoad = true } = options;

  const key = `events:${JSON.stringify([createdBy, upcomingOnly])}`;

  const {
    data: events,
    loading: listLoading,
    error: listError,
    refresh,
    mutate,
  } = useCachedQuery(
    key,
    async () => (await EventService.getEvents({ createdBy, upcomingOnly })) || [],
    { enabled: autoLoad, initial: EMPTY }
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const fetchEvents = useCallback(() => refresh({ force: true }), [refresh]);

  const getEvent = useCallback(async (id) => {
    try {
      setBusy(true);
      setError(null);
      return await EventService.getEventById(id);
    } catch (err) {
      console.error("Failed to load event:", err);
      setError(err.message || "Failed to load event.");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const createEvent = async (eventData) => {
    const newEvent = await EventService.createEvent(eventData);
    invalidate("events:");
    await fetchEvents();
    return newEvent;
  };

  const updateEvent = async (id, updates) => {
    const updatedEvent = await EventService.updateEvent(id, updates);
    invalidate("events:");
    await fetchEvents();
    return updatedEvent;
  };

  const deleteEvent = async (id) => {
    await EventService.deleteEvent(id);
    invalidate("events:");
    mutate((current) => current.filter((event) => event.id !== id));
  };

  return {
    events,
    loading: listLoading || busy,
    error: error || listError,

    fetchEvents,
    getEvent,
    createEvent,
    updateEvent,
    deleteEvent,
  };
}

export default useEvents;
