import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, useParams } from 'react-router-dom';
import { catchesApi } from '../../api/catches';
import { speciesApi } from '../../api/species';
import { locationsApi } from '../../api/locations';
import type { Species } from '../../types/species';
import type { Location } from '../../types/location';
import { CastDivider } from '../../components/CastDivider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { QuickAddLocationDialog } from '../../components/QuickAddLocationDialog';
import { X } from 'lucide-react';

const NO_LOCATION = '__none__';
const ADD_NEW_LOCATION = '__add_new__';

// Today's date as YYYY-MM-DD in the user's own timezone. toISOString() would give
// the UTC date, which can be a day off from the user's calendar.
function todayLocal(): string {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

const catchFormSchema = z.object({
  speciesId: z.string().min(1, 'Species is required'),
  locationId: z.string(),
  catchDate: z
    .string()
    .min(1, 'Date is required')
    // Evaluated on each validation (not once at load) so it stays correct if the tab is left open past midnight.
    // YYYY-MM-DD strings compare correctly as plain strings.
    .refine((v) => v <= todayLocal(), "Catch date can't be in the future."),
  weight: z.string(),
  length: z.string(),
  gearUsed: z.string(),
  baitUsed: z.string(),
  fishingMethod: z.string(),
  notes: z.string(),
  weatherConditions: z.string(),
  isPublic: z.boolean(),
});

type CatchFormValues = z.infer<typeof catchFormSchema>;

const emptyValues: CatchFormValues = {
  speciesId: '',
  locationId: '',
  catchDate: todayLocal(),
  weight: '',
  length: '',
  gearUsed: '',
  baitUsed: '',
  fishingMethod: '',
  notes: '',
  weatherConditions: '',
  isPublic: false,
};

interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
}

export function CatchForm() {
  const { id } = useParams();
  const isEdit = !!id;
  const navigate = useNavigate();

  const [species, setSpecies] = useState<Species[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  // Survive a failed save so a retry doesn't create a duplicate catch
  // or re-upload photos that already went through.
  const [createdCatchId, setCreatedCatchId] = useState<string | null>(null);
  const [uploadedPhotoIds, setUploadedPhotoIds] = useState<Set<string>>(new Set());

  // Every blob URL we create, so they can all be freed when leaving the page
  const [previewUrls] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previewUrls]);

  const handlePhotosSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
    const added = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.add(previewUrl);
      return { id: crypto.randomUUID(), file, previewUrl };
    });
    setPhotos((prev) => [...prev, ...added]);
    // Reset so picking the same file again (e.g. after removing it) still fires onChange
    e.target.value = '';
  };

  const removePhoto = (photoId: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrls.delete(target.previewUrl);
      }
      return prev.filter((p) => p.id !== photoId);
    });
  };
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const form = useForm<CatchFormValues>({
    resolver: zodResolver(catchFormSchema),
    defaultValues: emptyValues,
  });

  useEffect(() => {
    speciesApi.getAll().then(setSpecies).catch(() => {});
    locationsApi.getMine().then(setLocations).catch(() => {});

    if (isEdit) {
      catchesApi.getById(id!).then((c) => {
        form.reset({
          speciesId: c.speciesId,
          locationId: c.locationId ?? '',
          catchDate: c.catchDate.slice(0, 10),
          weight: c.weight?.toString() ?? '',
          length: c.length?.toString() ?? '',
          gearUsed: c.gearUsed ?? '',
          baitUsed: c.baitUsed ?? '',
          fishingMethod: c.fishingMethod ?? '',
          notes: c.notes ?? '',
          weatherConditions: c.weatherConditions ?? '',
          isPublic: c.isPublic,
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);

  const onSubmit = async (values: CatchFormValues) => {
    const payload = {
      speciesId: values.speciesId,
      locationId: values.locationId || null,
      catchDate: new Date(values.catchDate).toISOString(),
      weight: values.weight ? parseFloat(values.weight) : null,
      length: values.length ? parseFloat(values.length) : null,
      gearUsed: values.gearUsed || null,
      baitUsed: values.baitUsed || null,
      fishingMethod: values.fishingMethod || null,
      notes: values.notes || null,
      weatherConditions: values.weatherConditions || null,
      isPublic: values.isPublic,
    };

    try {
      let catchId = id ?? createdCatchId ?? undefined;
      if (catchId) {
        // Editing, or retrying after a failed upload: the catch already exists
        await catchesApi.update(catchId, payload);
      } else {
        const created = await catchesApi.create(payload);
        catchId = created.id;
        setCreatedCatchId(created.id);
      }

      for (const photo of photos) {
        if (uploadedPhotoIds.has(photo.id)) continue;
        await catchesApi.uploadMedia(catchId, photo.file);
        setUploadedPhotoIds((prev) => new Set(prev).add(photo.id));
      }

      navigate(`/catches/${catchId}`, { replace: true, state: { from: '/catches' } });
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Something went wrong. Please try again.';
      form.setError('root', { message });
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>{isEdit ? 'Edit catch' : 'Log a catch'}</CardTitle>
        </CardHeader>
        <CardContent>
          <CastDivider />

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="speciesId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Species *</FormLabel>
                    <Select
                      items={species.map((s) => ({ value: s.id, label: s.commonName }))}
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a species..." />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {species.map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.commonName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="locationId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Location</FormLabel>
                    <Select
                      items={[
                        { value: NO_LOCATION, label: 'No location / private' },
                        ...locations.map((l) => ({ value: l.id, label: l.name })),
                        { value: ADD_NEW_LOCATION, label: '+ Add new location' },
                      ]}
                      value={field.value || NO_LOCATION}
                      onValueChange={(v) => {
                        if (v === ADD_NEW_LOCATION) {
                          setQuickAddOpen(true);
                          return; // don't touch field.value — dialog decides what gets selected
                        }
                        field.onChange(v === NO_LOCATION ? '' : v);
                      }}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="No location / private" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NO_LOCATION}>No location / private</SelectItem>
                        {locations.map((l) => (
                          <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                        ))}
                        <SelectItem value={ADD_NEW_LOCATION}>+ Add new location</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />

                    <QuickAddLocationDialog
                      open={quickAddOpen}
                      onOpenChange={setQuickAddOpen}
                      onCreated={(newLocation) => {
                        setLocations((prev) => [...prev, newLocation]);
                        field.onChange(newLocation.id);
                      }}
                    />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="catchDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl><Input type="date" max={todayLocal()} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="weight"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Weight (kg)</FormLabel>
                      <FormControl><Input type="number" step="0.01" min="0.01" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="length"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Length (cm)</FormLabel>
                      <FormControl><Input type="number" step="any" min="0.01" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="gearUsed"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Gear used</FormLabel>
                    <FormControl><Input type="text" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="baitUsed"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Bait used</FormLabel>
                    <FormControl><Input type="text" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fishingMethod"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Method</FormLabel>
                    <FormControl><Input type="text" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="weatherConditions"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Weather</FormLabel>
                    <FormControl><Input type="text" {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes</FormLabel>
                    <FormControl><Textarea rows={3} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormItem>
                <FormLabel htmlFor="photos">Photos</FormLabel>
                <Input
                  id="photos"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotosSelected}
                />

                {photos.length > 0 && (
                  <ul className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4" aria-label="Selected photos">
                    {photos.map((p) => (
                      <li key={p.id} className="relative aspect-square overflow-hidden rounded-md border">
                        <img
                          src={p.previewUrl}
                          alt={`Preview of ${p.file.name}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removePhoto(p.id)}
                          aria-label={`Remove ${p.file.name}`}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </FormItem>

              <FormField
                control={form.control}
                name="isPublic"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center gap-2">
                    <FormControl>
                      <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormLabel className="mt-0!">Make this catch public</FormLabel>
                  </FormItem>
                )}
              />

              {form.formState.errors.root && (
                <p className="text-sm text-destructive" role="alert">
                  {form.formState.errors.root.message}
                </p>
              )}

              <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting} className="flex-1">
                  {form.formState.isSubmitting ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}