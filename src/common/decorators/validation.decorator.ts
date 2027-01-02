import { applyDecorators } from "@nestjs/common";
import { IsString, Matches, ValidateIf } from "class-validator";

export const IsName = () =>
  applyDecorators(
    IsString(),
    Matches(/\S/, { message: "$property should not be empty" }),
  );

export const IsOmittable = () => ValidateIf((_, value) => value !== undefined);
