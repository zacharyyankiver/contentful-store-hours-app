import { useCallback } from "react";
import { Flex, Select, IconButton, Text } from "@contentful/f36-components";
import { CloseIcon } from "@contentful/f36-icons";
import { TimeSlot } from "../types";

interface TimeSlotInputProps {
  slot: TimeSlot;
  onChange: (slot: TimeSlot) => void;
  onRemove: () => void;
  canRemove: boolean;
}

function generateTimeOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (let hour = 0; hour < 24; hour++) {
    for (let minute = 0; minute < 60; minute += 30) {
      const value = `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
      const period = hour >= 12 ? "PM" : "AM";
      const displayHour = hour % 12 || 12;
      const label = `${displayHour}:${minute.toString().padStart(2, "0")} ${period}`;
      options.push({ value, label });
    }
  }
  options.push({ value: "23:59", label: "11:59 PM" });
  return options;
}

const TIME_OPTIONS = generateTimeOptions();

function TimeSlotInput({
  slot,
  onChange,
  onRemove,
  canRemove,
}: TimeSlotInputProps) {
  const handleOpenChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onChange({
        ...slot,
        open: e.target.value,
      });
    },
    [slot, onChange],
  );

  const handleCloseChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onChange({
        ...slot,
        close: e.target.value,
      });
    },
    [slot, onChange],
  );

  return (
    <Flex alignItems="center" gap="spacingS">
      <Select
        id="open-time"
        value={slot.open}
        onChange={handleOpenChange}
        size="small"
        style={{ minWidth: "110px" }}
      >
        {TIME_OPTIONS.map((option) => (
          <Select.Option key={option.value} value={option.value}>
            {option.label}
          </Select.Option>
        ))}
      </Select>
      <Text fontColor="gray600">to</Text>
      <Select
        id="close-time"
        value={slot.close}
        onChange={handleCloseChange}
        size="small"
        style={{ minWidth: "110px" }}
      >
        {TIME_OPTIONS.map((option) => (
          <Select.Option key={option.value} value={option.value}>
            {option.label}
          </Select.Option>
        ))}
      </Select>
      {canRemove && (
        <IconButton
          variant="transparent"
          icon={<CloseIcon />}
          aria-label="Remove time slot"
          size="small"
          onClick={onRemove}
        />
      )}
    </Flex>
  );
}

export default TimeSlotInput;
