import {
  IsName,
  IsOmittable,
} from "@neatnest/common/decorators/validation.decorator";

export class UpdateRoomDto {
  @IsOmittable()
  @IsName()
  name?: string;
}
