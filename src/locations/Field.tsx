import { useEffect, useState, useCallback } from "react";
import { FieldAppSDK } from "@contentful/app-sdk";
import { useSDK, useAutoResizer } from "@contentful/react-apps-toolkit";
import { Button, Stack, Text, Badge, Box } from "@contentful/f36-components";
import { ClockIcon } from "@contentful/f36-icons";
import {
  HoursOfOperation,
  DEFAULT_HOURS,
  DAYS_OF_WEEK,
  DAY_LABELS,
  DayHours,
} from "../types";

function formatTimeSlot(slot: { open: string; close: string }): string {
  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    const period = hours >= 12 ? "PM" : "AM";
    const displayHours = hours % 12 || 12;
    return `${displayHours}:${minutes.toString().padStart(2, "0")} ${period}`;
  };
  return `${formatTime(slot.open)} - ${formatTime(slot.close)}`;
}

function formatDayHours(dayHours: DayHours): string[] {
  if (!dayHours.isOpen) {
    return ["Closed"];
  }
  if (dayHours.is24Hours) {
    return ["Open 24 hours"];
  }
  return dayHours.slots.map(formatTimeSlot);
}

function Field() {
  const sdk = useSDK<FieldAppSDK>();
  useAutoResizer();

  const [hours, setHours] = useState<HoursOfOperation>(() => {
    const value = sdk.field.getValue();
    return value && typeof value === "object" ? value : DEFAULT_HOURS;
  });

  const handleEditHours = useCallback(async () => {
    const result = await sdk.dialogs.openCurrentApp({
      parameters: { hours },
    });
    if (result) {
      setHours(result);
      sdk.field.setValue(result);
    }
  }, [sdk, hours]);

  const openDaysCount = DAYS_OF_WEEK.filter((day) => hours[day].isOpen).length;

  return (
    <Box>
      <Stack flexDirection="column" spacing="spacingS" alignItems="flex-start">
        <Stack flexDirection="row" spacing="spacingS" alignItems="center">
          <Button
            variant="secondary"
            startIcon={<ClockIcon />}
            onClick={handleEditHours}
          >
            Edit Hours of Operation
          </Button>
          <Badge variant={openDaysCount > 0 ? "positive" : "secondary"}>
            {openDaysCount} {openDaysCount === 1 ? "day" : "days"} open
          </Badge>
        </Stack>

        <Box
          style={{
            width: "100%",
            backgroundColor: "#f7f9fa",
            borderRadius: "4px",
            padding: "12px",
          }}
        >
          <Stack flexDirection="column" spacing="spacingXs">
            {DAYS_OF_WEEK.map((day) => (
              <Stack
                key={day}
                flexDirection="row"
                justifyContent="flex-start"
                alignItems="flex-start"
                spacing="spacingM"
              >
                <Text
                  fontWeight="fontWeightMedium"
                  fontColor={hours[day].isOpen ? "gray900" : "gray500"}
                  style={{ minWidth: "100px" }}
                >
                  {DAY_LABELS[day]}
                </Text>
                <Stack flexDirection="column" spacing="none">
                  {formatDayHours(hours[day]).map((line, index) => (
                    <Text
                      key={index}
                      fontColor={hours[day].isOpen ? "gray700" : "gray500"}
                      style={{ textAlign: "left" }}
                    >
                      {line}
                    </Text>
                  ))}
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}

export default Field;
