import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfigAppSDK } from "@contentful/app-sdk";
import { useSDK } from "@contentful/react-apps-toolkit";
import {
  Box,
  Card,
  Checkbox,
  Flex,
  Form,
  FormControl,
  Heading,
  Note,
  Paragraph,
  Select,
  Spinner,
  Stack,
  Text,
} from "@contentful/f36-components";
import {
  AppInstallationParameters,
  ClockFormat,
} from "../types";

interface JsonFieldOption {
  contentTypeId: string;
  contentTypeName: string;
  fieldId: string;
  fieldName: string;
  isEnabled: boolean;
  originalEnabled: boolean;
}

const DEFAULT_INSTALLATION_PARAMETERS: Required<AppInstallationParameters> = {
  clockFormat: "12h",
  selectedFieldIds: [],
};

function getSelectionId(contentTypeId: string, fieldId: string) {
  return `${contentTypeId}:${fieldId}`;
}

function ConfigScreen() {
  const sdk = useSDK<ConfigAppSDK<AppInstallationParameters>>();
  const [clockFormat, setClockFormat] = useState<ClockFormat>("12h");
  const [fieldOptions, setFieldOptions] = useState<JsonFieldOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const installTriggeredRef = useRef(false);

  const loadFieldOptions = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const currentParameters =
        (await sdk.app.getParameters()) ?? DEFAULT_INSTALLATION_PARAMETERS;
      setClockFormat(currentParameters.clockFormat ?? "12h");

      const contentTypesResponse = (await sdk.cma.contentType.getMany({})) as {
        items?: Array<{
          name: string;
          sys: { id: string };
          fields?: Array<{ id: string; name: string; type: string }>;
        }>;
      };

      const contentTypes = contentTypesResponse.items ?? [];
      const jsonFieldOptions = await Promise.all(
        contentTypes.map(async (contentType) => {
          const editorInterface = (await sdk.cma.editorInterface.get({
            contentTypeId: contentType.sys.id,
          })) as {
            controls?: Array<{
              fieldId: string;
              widgetId?: string;
              widgetNamespace?: string;
            }>;
          };

          const eligibleFields = (contentType.fields ?? []).filter(
            (field) => field.type === "Object",
          );

          return eligibleFields.map((field) => {
            const matchingControl = (editorInterface.controls ?? []).find(
              (control) => control.fieldId === field.id,
            );
            const isConfiguredForApp =
              matchingControl?.widgetNamespace === "app" &&
              matchingControl.widgetId === sdk.ids.app;
            const persistedSelection =
              currentParameters.selectedFieldIds?.includes(
                getSelectionId(contentType.sys.id, field.id),
              ) ?? false;

            const isEnabled = isConfiguredForApp || persistedSelection;

            return {
              contentTypeId: contentType.sys.id,
              contentTypeName: contentType.name,
              fieldId: field.id,
              fieldName: field.name,
              isEnabled,
              originalEnabled: isConfiguredForApp,
            };
          });
        }),
      );

      setFieldOptions(jsonFieldOptions.flat());
    } catch (loadError) {
      console.error(loadError);
      setError("Failed to load content types and JSON fields.");
    } finally {
      setIsLoading(false);
      sdk.app.setReady();
    }
  }, [sdk]);

  useEffect(() => {
    loadFieldOptions();
  }, [loadFieldOptions]);

  const onConfigure = useCallback(async () => {
    const selectedFieldIds = fieldOptions
      .filter((field) => field.isEnabled)
      .map((field) => getSelectionId(field.contentTypeId, field.fieldId));

    if (selectedFieldIds.length === 0) {
      sdk.notifier.error("Select at least one JSON field before installing.");
      return false;
    }

    installTriggeredRef.current = true;

    return {
      parameters: {
        clockFormat,
        selectedFieldIds,
      },
      targetState: await sdk.app.getCurrentState(),
    };
  }, [clockFormat, fieldOptions, sdk]);

  useEffect(() => {
    sdk.app.onConfigure(onConfigure);
  }, [sdk, onConfigure]);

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

      const changedContentTypeIds = Array.from(
        new Set(
          fieldOptions
            .filter((field) => field.isEnabled !== field.originalEnabled)
            .map((field) => field.contentTypeId),
        ),
      );

      await Promise.all(
        changedContentTypeIds.map(async (contentTypeId) => {
          const editorInterface = (await sdk.cma.editorInterface.get({
            contentTypeId,
          })) as {
            controls?: Array<{
              fieldId: string;
              widgetId?: string;
              widgetNamespace?: string;
            }>;
          };

          const changedFields = fieldOptions.filter(
            (field) => field.contentTypeId === contentTypeId,
          );
          const changedFieldIds = new Set(
            changedFields.map((field) => field.fieldId),
          );

          const untouchedControls = (editorInterface.controls ?? []).filter(
            (control) => !changedFieldIds.has(control.fieldId),
          );

          const updatedControls = [
            ...untouchedControls,
            ...changedFields.map((field) =>
              field.isEnabled
                ? {
                    fieldId: field.fieldId,
                    widgetId: sdk.ids.app,
                    widgetNamespace: "app",
                  }
                : {
                    fieldId: field.fieldId,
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

      setFieldOptions((currentOptions) =>
        currentOptions.map((field) => ({
          ...field,
          originalEnabled: field.isEnabled,
        })),
      );
    });
  }, [fieldOptions, sdk]);

  const groupedFieldOptions = useMemo(() => {
    return fieldOptions.reduce<Record<string, JsonFieldOption[]>>(
      (groups, field) => {
        const group = groups[field.contentTypeName] ?? [];
        group.push(field);
        groups[field.contentTypeName] = group;
        return groups;
      },
      {},
    );
  }, [fieldOptions]);

  const handleToggleField = useCallback(
    (selectionId: string) => {
      setFieldOptions((currentOptions) =>
        currentOptions.map((field) =>
          getSelectionId(field.contentTypeId, field.fieldId) === selectionId
            ? { ...field, isEnabled: !field.isEnabled }
            : field,
        ),
      );
    },
    [],
  );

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
          <Stack flexDirection="column" spacing="spacingL">
            <Box>
              <Heading>Set up Closing Time</Heading>
              <Paragraph>
                Choose which JSON fields should use Closing Time and how times
                should be displayed to editors.
              </Paragraph>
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
                Stored values remain in `HH:MM` JSON format. This only changes
                how editors see the time selectors and summaries.
              </FormControl.HelpText>
            </FormControl>

            <Box>
              <Heading as="h2">Assign JSON fields</Heading>
              <Paragraph>
                Select the JSON object fields where Closing Time should become
                the default field editor.
              </Paragraph>
            </Box>

            {fieldOptions.length === 0 ? (
              <Note variant="warning">
                No JSON object fields were found in this space yet. Add a JSON
                field to a content type, then reopen this screen.
              </Note>
            ) : (
              <Stack flexDirection="column" spacing="spacingM">
                {Object.entries(groupedFieldOptions)
                  .sort(([left], [right]) => left.localeCompare(right))
                  .map(([contentTypeName, fields]) => (
                    <Card
                      key={contentTypeName}
                      style={{ backgroundColor: "#f7f9fa", padding: "16px" }}
                    >
                      <Stack flexDirection="column" spacing="spacingS">
                        <Text fontWeight="fontWeightDemiBold">
                          {contentTypeName}
                        </Text>
                        {fields
                          .slice()
                          .sort((left, right) =>
                            left.fieldName.localeCompare(right.fieldName),
                          )
                          .map((field) => {
                            const selectionId = getSelectionId(
                              field.contentTypeId,
                              field.fieldId,
                            );

                            return (
                              <Checkbox
                                key={selectionId}
                                id={selectionId}
                                isChecked={field.isEnabled}
                                onChange={() => handleToggleField(selectionId)}
                              >
                                {field.fieldName}
                              </Checkbox>
                            );
                          })}
                      </Stack>
                    </Card>
                  ))}
              </Stack>
            )}
          </Stack>
        </Form>
      </Card>
    </Flex>
  );
}

export default ConfigScreen;
