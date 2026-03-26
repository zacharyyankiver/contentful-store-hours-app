import { useMemo, useState } from "react";
import { Autocomplete, Flex, Pill, Text } from "@contentful/f36-components";

interface ContentTypeOption {
  id: string;
  name: string;
  jsonFieldCount: number;
}

interface ContentTypePickerProps {
  contentTypes: ContentTypeOption[];
  selectedContentTypeIds: string[];
  onSelectionChange: (contentTypeIds: string[]) => void;
}

function ContentTypePicker({
  contentTypes,
  selectedContentTypeIds,
  onSelectionChange,
}: ContentTypePickerProps) {
  const [inputValue, setInputValue] = useState("");

  const filteredOptions = useMemo(() => {
    if (!inputValue) {
      return contentTypes;
    }

    const query = inputValue.toLowerCase();

    return contentTypes.filter((contentType) =>
      contentType.name.toLowerCase().includes(query),
    );
  }, [contentTypes, inputValue]);

  const selectedPills = useMemo(() => {
    return selectedContentTypeIds
      .map((id) => contentTypes.find((contentType) => contentType.id === id))
      .filter(Boolean) as ContentTypeOption[];
  }, [contentTypes, selectedContentTypeIds]);

  return (
    <div>
      <Autocomplete
        items={filteredOptions}
        onInputValueChange={setInputValue}
        onSelectItem={(item) => {
          const isSelected = selectedContentTypeIds.includes(item.id);
          onSelectionChange(
            isSelected
              ? selectedContentTypeIds.filter((id) => id !== item.id)
              : [...selectedContentTypeIds, item.id],
          );
        }}
        itemToString={(item) => item.name}
        placeholder="Select content types..."
        textOnAfterSelect="preserve"
        closeAfterSelect={false}
        showEmptyList
        listWidth="full"
        usePortal
        renderItem={(item) => (
          <Flex
            alignItems="center"
            justifyContent="space-between"
            gap="spacingM"
          >
            <Text fontWeight="fontWeightMedium">{item.name}</Text>
            <Text fontColor="gray600">
              {item.jsonFieldCount} JSON field
              {item.jsonFieldCount === 1 ? "" : "s"}
            </Text>
          </Flex>
        )}
      />

      {selectedPills.length > 0 && (
        <Flex gap="spacingXs" flexWrap="wrap" marginTop="spacingM">
          {selectedPills.map((contentType) => (
            <Pill
              key={contentType.id}
              label={contentType.name}
              onClose={() =>
                onSelectionChange(
                  selectedContentTypeIds.filter((id) => id !== contentType.id),
                )
              }
            />
          ))}
        </Flex>
      )}
    </div>
  );
}

export default ContentTypePicker;
