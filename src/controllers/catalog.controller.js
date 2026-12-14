import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  getCatalog as getCatalogSvc,
  addCatalogItem as addCatalogItemSvc,
  addClassCatalogItem as addClassCatalogItemSvc,
  deleteClassCatalogItem as deleteClassCatalogItemSvc,
  renameCatalogItem as renameCatalogItemSvc,
  deleteCatalogItem as deleteCatalogItemSvc,
} from "../services/catalog.service.js";

const kindParam = (req) => String(req.params.kind || "");

export const getCatalog = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Catalog retrieved", await getCatalogSvc(req.user))
);

export const addCatalogItem = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Added",
    await addCatalogItemSvc(req.user, kindParam(req), req.body?.name),
    201
  )
);

export const addClassCatalogItem = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Class added",
    await addClassCatalogItemSvc(req.user, req.body || {}),
    201
  )
);

export const deleteClassCatalogItem = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Class deleted",
    await deleteClassCatalogItemSvc(req.user, req.params?.name || req.query?.name)
  )
);

export const renameCatalogItem = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Renamed",
    await renameCatalogItemSvc(req.user, kindParam(req), req.body?.from, req.body?.to)
  )
);

export const deleteCatalogItem = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Deleted",
    await deleteCatalogItemSvc(req.user, kindParam(req), req.query?.name)
  )
);