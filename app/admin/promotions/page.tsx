"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { getErrorMessage } from "@/lib/utils/error";
import { Card, Button, Input, Textarea } from "@/components/ui";
import { Trash2, CheckCircle, XCircle } from "lucide-react";
import Image from "next/image";

interface Promotion {
  id: string;
  title: string | null;
  description: string | null;
  image_url: string;
  is_active: boolean;
  target_url: string;
  created_at: string;
}

export default function AdminPromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetUrl, setTargetUrl] = useState("/contact");
  const [isActive, setIsActive] = useState(true);

  const supabase = createClient();

  const fetchPromotions = useCallback(async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("promotions")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setPromotions(data || []);
    } catch (err: unknown) {
      setError(getErrorMessage(err) || "Failed to fetch promotions");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchPromotions();
  }, [fetchPromotions]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }

    if (!file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // fetchPromotions is now declared earlier.

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select an image");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      // 1. Upload image to Storage
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from("promotions")
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // 2. Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from("promotions")
        .getPublicUrl(filePath);

      // 3. Get admin profile ID
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      // 4. Insert into database
      const { data: inserted, error: insertError } = await supabase
        .from("promotions")
        .insert({
          title: title || null,
          description: description || null,
          image_url: publicUrl,
          target_url: targetUrl || "/contact",
          is_active: isActive,
          created_by: user.id
        }).select("id").single();

      if (insertError) throw insertError;

      const { logPromotionAction } = await import("@/app/admin/actions");
      await logPromotionAction("PROMOTION_CREATED", inserted.id, title, isActive);

      // Reset form
      setFile(null);
      setTitle("");
      setDescription("");
      setTargetUrl("/contact");
      setIsActive(true);
      
      // Refresh list
      fetchPromotions();
    } catch (err: unknown) {
      setError(getErrorMessage(err) || "Failed to create promotion");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (id: string, currentStatus: boolean, title: string | null) => {
    try {
      const { error } = await supabase
        .from("promotions")
        .update({ is_active: !currentStatus })
        .eq("id", id);

      if (error) throw error;
      
      const { logPromotionAction } = await import("@/app/admin/actions");
      await logPromotionAction(!currentStatus ? "PROMOTION_ACTIVATED" : "PROMOTION_DEACTIVATED", id, title || undefined);

      fetchPromotions();
    } catch (err: unknown) {
      setError(getErrorMessage(err) || "Failed to update status");
    }
  };

  const deletePromotion = async (id: string, imageUrl: string, title: string | null) => {
    if (!confirm("Are you sure you want to delete this promotion?")) return;
    
    try {
      // Delete from DB first
      const { error: dbError } = await supabase
        .from("promotions")
        .delete()
        .eq("id", id);
      
      if (dbError) throw dbError;

      const { logPromotionAction } = await import("@/app/admin/actions");
      await logPromotionAction("PROMOTION_DELETED", id, title || undefined);

      // Try to extract path from URL and delete from storage
      const urlParts = imageUrl.split("/promotions/");
      if (urlParts.length > 1) {
        const filePath = urlParts[1];
        await supabase.storage.from("promotions").remove([filePath]);
      }

      fetchPromotions();
    } catch (err: unknown) {
      setError(getErrorMessage(err) || "Failed to delete promotion");
    }
  };

  if (loading) {
    return (
      <Card>
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Promotions</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Manage promotional popups shown to students</p>
      </div>

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-lg text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <form onSubmit={handleUpload}>
        <Card>
          <h2 className="text-lg font-semibold mb-4">Create New Promotion</h2>
          
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Image *</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-slate-500
                    file:mr-4 file:py-2 file:px-4
                    file:rounded-md file:border-0
                    file:text-sm file:font-semibold
                    file:bg-blue-50 file:text-blue-700
                    hover:file:bg-blue-100"
                  required
                />
              </div>

              <Input
                label="Title (Optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Special Offer!"
              />

              <Input
                label="Target URL"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="e.g., /contact or https://..."
              />

              <div className="flex items-center gap-2 mt-4">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-600"
                />
                <label htmlFor="isActive" className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Set as Active Immediately
                </label>
              </div>
            </div>

            <div className="space-y-4">
              <Textarea
                label="Description (Optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={5}
                placeholder="Brief description to show under the image"
              />
              
              {previewUrl ? (
                <div className="mt-4">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Preview:</p>
                  <div className="relative h-40 w-full rounded-md overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrl}
                      alt="Promotion image preview"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>
              ) : file ? (
                <div className="mt-4">
                  <p className="text-sm text-red-500">Selected file is not a valid image preview.</p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <Button type="submit" loading={saving}>
              Upload Promotion
            </Button>
          </div>
        </Card>
      </form>

      <Card>
        <h2 className="text-lg font-semibold mb-4">Existing Promotions</h2>
        {promotions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">No promotions found.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {promotions.map((promo) => (
              <div key={promo.id} className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col bg-white dark:bg-slate-900">
                <div className="relative h-48 w-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
                  <Image
                    src={promo.image_url}
                    alt={promo.title || "Promotion"}
                    fill
                    className="object-contain"
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  />
                  <div className="absolute top-2 right-2 flex gap-1">
                    <button
                      type="button"
                      onClick={() => toggleStatus(promo.id, promo.is_active, promo.title)}
                      className={`p-1.5 rounded-full ${promo.is_active ? 'bg-green-700 text-white' : 'bg-slate-600 text-white'} hover:opacity-80 transition-opacity`}
                      title={promo.is_active ? "Deactivate" : "Activate"}
                      aria-label={promo.is_active ? "Deactivate" : "Activate"}
                    >
                      {promo.is_active ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePromotion(promo.id, promo.image_url, promo.title)}
                      className="p-1.5 rounded-full bg-red-600 text-white hover:opacity-80 transition-opacity"
                      title="Delete"
                      aria-label="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {promo.is_active && (
                    <div className="absolute top-2 left-2 bg-green-700 text-white text-xs font-bold px-2 py-1 rounded">
                      ACTIVE
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col">
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100 truncate">{promo.title || "Untitled"}</h3>
                  {promo.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 mt-1">{promo.description}</p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-auto pt-2">
                    {new Date(promo.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
