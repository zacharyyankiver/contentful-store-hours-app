import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfigAppSDK } from "@contentful/app-sdk";
import { useSDK } from "@contentful/react-apps-toolkit";
import {
  Box,
  Card,
  Flex,
  Form,
  FormControl,
  Heading,
  Note,
  Paragraph,
  Select,
  Spinner,
  Stack,
  Switch,
} from "@contentful/f36-components";
import ContentTypePicker from "../components/ContentTypePicker";
import DayRow from "../components/DayRow";
import {
  AppInstallationParameters,
  ClockFormat,
  DEFAULT_HOURS,
  DAYS_OF_WEEK,
  DayHours,
  DayOfWeek,
  HoursOfOperation,
} from "../types";
import { cloneHours, normalizeHours } from "../utils/hours";

interface ContentTypeWithJsonFields {
  id: string;
  name: string;
  jsonFieldIds: string[];
}

const DEFAULT_INSTALLATION_PARAMETERS: Required<AppInstallationParameters> = {
  clockFormat: "12h",
  selectedContentTypeIds: [],
  useCustomDefaults: false,
  defaultHours: cloneHours(DEFAULT_HOURS),
};

function ConfigScreen() {
  const sdk = useSDK<ConfigAppSDK<AppInstallationParameters>>();
  const [clockFormat, setClockFormat] = useState<ClockFormat>("12h");
  const [contentTypes, setContentTypes] = useState<ContentTypeWithJsonFields[]>(
    [],
  );
  const [selectedContentTypeIds, setSelectedContentTypeIds] = useState<
    string[]
  >([]);
  const [useCustomDefaults, setUseCustomDefaults] = useState(false);
  const [defaultHours, setDefaultHours] = useState<HoursOfOperation>(
    cloneHours(DEFAULT_HOURS),
  );
  const [initialAssignments, setInitialAssignments] = useState<
    Record<string, boolean>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const installTriggeredRef = useRef(false);

  const contentTypeMap = useMemo(() => {
    return contentTypes.reduce<Record<string, ContentTypeWithJsonFields>>(
      (map, contentType) => {
        map[contentType.id] = contentType;
        return map;
      },
      {},
    );
  }, [contentTypes]);

  const loadConfiguration = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const currentParameters =
        (await sdk.app.getParameters()) ?? DEFAULT_INSTALLATION_PARAMETERS;
      const savedContentTypeIds = currentParameters.selectedContentTypeIds ?? [];
      const savedDefaultHours = normalizeHours(
        currentParameters.defaultHours,
        DEFAULT_HOURS,
      );

      setClockFormat(currentParameters.clockFormat ?? "12h");
      setUseCustomDefaults(currentParameters.useCustomDefaults ?? false);
      setDefaultHours(savedDefaultHours);

      const response = (await sdk.cma.contentType.getMany({})) as {
        items?: Array<{
          name: string;
          sys: { id: string };
          fields?: Array<{ id: string; name: string; type: string }>;
        }>;
      };

      const eligibleContentTypes = await Promise.all(
        (response.items ?? []).map(async (contentType) => {
          const jsonFieldIds = (contentType.fields ?? [])
            .filter((field) => field.type === "Object")
            .map((field) => field.id);

          if (jsonFieldIds.length === 0) {
            return null;
          }

          const editorInterface = (await sdk.cma.editorInterface.get({
            contentTypeId: contentType.sys.id,
          })) as {
            controls?: Array<{
              fieldId: string;
              widgetId?: string;
              widgetNamespace?: string;
            }>;
          };

          const appAssignedToAllJsonFields = jsonFieldIds.every((fieldId) => {
            const control = (editorInterface.controls ?? []).find(
              (entry) => entry.fieldId === fieldId,
            );

            return (
              control?.widgetNamespace === "app" &&
              control.widgetId === sdk.ids.app
            );
          });

          return {
            id: contentType.sys.id,
            name: contentType.name,
            jsonFieldIds,
            initiallyAssigned:
              appAssignedToAllJsonFields ||
              savedContentTypeIds.includes(contentType.sys.id),
          };
        }),
      );

      const filteredContentTypes = eligibleContentTypes.filter(Boolean) as Array<
        ContentTypeWithJsonFields & { initiallyAssigned: boolean }
      >;

      setContentTypes(
        filteredContentTypes.map(({ initiallyAssigned, ...contentType }) => ({
          ...contentType,
        })),
      );
      setSelectedContentTypeIds(
        filteredContentTypes
          .filter((contentType) => contentType.initiallyAssigned)
          .map((contentType) => contentType.id),
      );
      setInitialAssignments(
        filteredContentTypes.reduce<Record<string, boolean>>((map, contentType) => {
          map[contentType.id] = contentType.initiallyAssigned;
          return map;
        }, {}),
      );
    } catch (loadError) {
      console.error(loadError);
      setError("Failed to load content types and app configuration.");
    } finally {
      setIsLoading(false);
      sdk.app.setReady();
    }
  }, [sdk]);

  useEffect(() => {
    loadConfiguration();
  }, [loadConfiguration]);

  const onConfigure = useCallback(async () => {
    if (selectedContentTypeIds.length === 0) {
      sdk.notifier.error("Select at least one content type before installing.");
      return false;
    }

    installTriggeredRef.current = true;

    return {
      parameters: {
        clockFormat,
        selectedContentTypeIds,
        useCustomDefaults,
        defaultHours: useCustomDefaults ? normalizeHours(defaultHours) : undefined,
      },
      targetState: await sdk.app.getCurrentState(),
    };
  }, [clockFormat, defaultHours, sdk, selectedContentTypeIds, useCustomDefaults]);

  useEffect(() => {
    sdk.app.onConfigure(onConfigure);
  }, [onConfigure, sdk]);

  useEffect(() => {
    sdk.app.onConfigurationCompleted(async (completionError) => {
      if (!installTriggeredRef.current) {
        return;
      }

      installTriggeredRef.current = false;

      if (completionError) {
        sdk.notifier.error(completionError.message);
        return;
      }

      const changedContentTypeIds = contentTypes
        .map((contentType) => contentType.id)
        .filter(
          (contentTypeId) =>
            Boolean(initialAssignments[contentTypeId]) !==
            selectedContentTypeIds.includes(contentTypeId),
        );

      await Promise.all(
        changedContentTypeIds.map(async (contentTypeId) => {
          const contentType = contentTypeMap[contentTypeId];

          if (!contentType) {
            return;
          }

          const editorInterface = (await sdk.cma.editorInterface.get({
            contentTypeId,
          })) as {
            controls?: Array<{
              fieldId: string;
              widgetId?: string;
              widgetNamespace?: string;
            }>;
          };

          const jsonFieldIds = new Set(contentType.jsonFieldIds);
          const untouchedControls = (editorInterface.controls ?? []).filter(
            (control) => !jsonFieldIds.has(control.fieldId),
          );
          const assignApp = selectedContentTypeIds.includes(contentTypeId);

          const updatedControls = [
            ...untouchedControls,
            ...contentType.jsonFieldIds.map((fieldId) =>
              assignApp
                ? {
                    fieldId,
                    widgetId: sdk.ids.app,
                    widgetNamespace: "app",
                  }
                : {
                    fieldId,
                    widgetId: "objectEditor",
                    widgetNamespace: "builtin",
                  },
            ),
          ];

          await sdk.cma.editorInterface.update(
            { contentTypeId },
            {
              ...editorInterface,
              controls: updatedControls,
            } as never,
          );
        }),
      );

      setInitialAssignments(
        contentTypes.reduce<Record<string, boolean>>((map, contentType) => {
          map[contentType.id] = selectedContentTypeIds.includes(contentType.id);
          return map;
        }, {}),
      );
    });
  }, [contentTypeMap, contentTypes, initialAssignments, sdk, selectedContentTypeIds]);

  const pickerOptions = useMemo(() => {
    return contentTypes
      .slice()
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((contentType) => ({
        id: contentType.id,
        name: contentType.name,
        jsonFieldCount: contentType.jsonFieldIds.length,
      }));
  }, [contentTypes]);

  const handleDefaultDayChange = useCallback(
    (day: DayOfWeek, dayHours: DayHours) => {
      setDefaultHours((currentHours) => ({
        ...currentHours,
        [day]: dayHours,
      }));
    },
    [],
  );

  const handleCopyDefaultsToAll = useCallback((sourceDay: DayOfWeek) => {
    setDefaultHours((currentHours) => {
      const nextHours = cloneHours(currentHours);
      const sourceHours = currentHours[sourceDay];

      DAYS_OF_WEEK.forEach((day) => {
        nextHours[day] = {
          isOpen: sourceHours.isOpen,
          is24Hours: sourceHours.is24Hours,
          slots: sourceHours.slots.map((slot) => ({ ...slot })),
        };
      });

      return nextHours;
    });
  }, []);

  const handleCopyDefaultsToWeekdays = useCallback((sourceDay: DayOfWeek) => {
    setDefaultHours((currentHours) => {
      const nextHours = cloneHours(currentHours);
      const sourceHours = currentHours[sourceDay];

      ["monday", "tuesday", "wednesday", "thursday", "friday"].forEach(
        (day) => {
          nextHours[day as DayOfWeek] = {
            isOpen: sourceHours.isOpen,
            is24Hours: sourceHours.is24Hours,
            slots: sourceHours.slots.map((slot) => ({ ...slot })),
          };
        },
      );

      return nextHours;
    });
  }, []);

  if (isLoading) {
    return (
      <Flex alignItems="center" justifyContent="center" padding="spacingXl">
        <Spinner />
      </Flex>
    );
  }

  if (error) {
    return (
      <Flex justifyContent="center" padding="spacingXl">
        <Note variant="negative">{error}</Note>
      </Flex>
    );
  }

  return (
    <Flex justifyContent="center" padding="spacingXl">
      <Card style={{ width: "100%", maxWidth: "960px" }}>
        <Form>
          <Stack flexDirection="column" spacing="spacingXl">
            <Box>
              <Heading>Set up Closing Time</Heading>
              <Paragraph>
                Configure where Closing Time appears and how authors should see
                store hours while editing content.
              </Paragraph>
            </Box>

            <Box>
              <Heading as="h2" marginBottom="spacingS">
                Assign content types
              </Heading>
              <Paragraph marginBottom="spacingM">
                Select the content type(s) you want to use with Closing Time.
                You can change this anytime by navigating to the &quot;Fields&quot;
                tab in your content model and unassigning the app from the JSON
                field.
              </Paragraph>
              {pickerOptions.length === 0 ? (
                <Note variant="warning">
                  No content types with JSON object fields were found in this
                  space yet.
                </Note>
              ) : (
                <FormControl>
                  <FormControl.Label>Content types</FormControl.Label>
                  <ContentTypePicker
                    contentTypes={pickerOptions}
                    selectedContentTypeIds={selectedContentTypeIds}
                    onSelectionChange={setSelectedContentTypeIds}
                  />
                </FormControl>
              )}
            </Box>

            <FormControl>
              <FormControl.Label>Time display format</FormControl.Label>
              <Select
                value={clockFormat}
                onChange={(event) =>
                  setClockFormat(event.target.value as ClockFormat)
                }
              >
                <Select.Option value="12h">12-hour clock</Select.Option>
                <Select.Option value="24h">24-hour clock</Select.Option>
              </Select>
              <FormControl.HelpText>
                Stored values stay in `HH:MM` JSON format. This only changes how
                authors see times in the field summary and editor.
              </FormControl.HelpText>
            </FormControl>

            <Box>
              <Heading as="h2" marginBottom="spacingS">
                Default hours
              </Heading>
              <Flex alignItems="flex-start" gap="spacingM">
                <Switch
                  id="use-custom-defaults"
                  isChecked={useCustomDefaults}
                  onChange={() => setUseCustomDefaults((enabled) => !enabled)}
                />
                <Box>
                  <Paragraph marginBottom="none" style={{ fontWeight: 600 }}>
                    Set default hours before install
                  </Paragraph>
                  <Paragraph marginTop="none" marginBottom="none">
                    Enable default opening and closing hours for each day. If
                    disabled, Closing Time keeps the current built-in defaults.
                  </Paragraph>
                </Box>
              </Flex>

              {useCustomDefaults && (
                <Box marginTop="spacingL">
                  <Paragraph>
                    Configure the initial hours authors should see the first
                    time they open Closing Time on an empty field.
                  </Paragraph>
                  <Card style={{ backgroundColor: "#f7f9fa", padding: "16px" }}>
                    <Stack flexDirection="column" spacing="spacingM">
                      {DAYS_OF_WEEK.map((day) => (
                        <DayRow
                          key={day}
                          day={day}
                          dayHours={defaultHours[day]}
                          onChange={(dayHours) =>
                            handleDefaultDayChange(day, dayHours)
                          }
                          onCopyToAll={() => handleCopyDefaultsToAll(day)}
                          onCopyToWeekdays={() =>
                            handleCopyDefaultsToWeekdays(day)
                          }
                          clockFormat={clockFormat}
                        />
                      ))}
                    </Stack>
                  </Card>
                </Box>
              )}
            </Box>
          </Stack>
        </Form>
      </Card>
    </Flex>
  );
}

export default ConfigScreen;
